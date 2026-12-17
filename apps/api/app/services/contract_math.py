"""Deterministic arithmetic on contract wording (#346): no model does the sums.

What it reads from the contract text:
* a working day: "с 09:00 до 19:00", "09.00–18.00", "с 9 до 18 часов";
* a break: "перерыв ... 30 минут", "обеденный перерыв продолжительностью один час";
* working days per week: "шестидневная рабочая неделя", "6 дней в неделю",
  "с понедельника по субботу", "алты күндік";
* "<number> <unit>" amounts (months, days, hours), via the same parser as the offline judge;
* a term "с 01.02.2026 по 31.01.2026" (date order and length).

What it never does: invent a legal limit. A limit is only taken from the text of a norm that
retrieval returned from the notebook's own sources, and the calculation keeps that chunk's id,
so the UI can show where the number comes from. No limit found → the calculation is shown
without a comparison and says that the norm was not found.

Every result is a plain dict (stored as JSONB on the finding): `key` names the calculation for
the UI's translated label, `expr` is a language-neutral formula ("19:00 − 09:00 − 0:30 = 9.5").
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from typing import Any

from app.integrations.fake_judge import Amount, _comparable, amounts, limits, parse_number

HOUR = r"(?:2[0-3]|[01]?\d)"  # "22" before "2": the longer hour wins
TIME_RANGE = re.compile(
    rf"(?:\bс\s+|\b)(?P<h1>{HOUR})(?:[:.](?P<m1>[0-5]\d))?\s*(?:ч\.?|час\w*)?\s*"
    rf"(?:до|–|—|-|по)\s*(?P<h2>{HOUR})(?:[:.](?P<m2>[0-5]\d))?(?!\d)",
    re.I,
)
# Kazakh: "сағат 08:00-ден 20:00-ге дейін", "9-дан 18-ге дейін"
TIME_RANGE_KK = re.compile(
    rf"\b(?P<h1>{HOUR})(?:[:.](?P<m1>[0-5]\d))?\s*-?\s*(?:ден|тен|дан|тан)\s+"
    rf"(?P<h2>{HOUR})(?:[:.](?P<m2>[0-5]\d))?\s*-?\s*(?:ге|ке|ға|қа)?\s+дейін",
    re.I,
)
BREAK_RX = re.compile(r"перерыв\w*|үзіліс\w*", re.I)
WORD = re.compile(r"\d+|[а-яёәғқңөұүһі]+", re.I)
DAYS_WORDS = {
    "шестидневн": 6,
    "пятидневн": 5,
    "семидневн": 7,
    "четырехдневн": 4,
    "четырёхдневн": 4,
    "алты күндік": 6,
    "бес күндік": 5,
}
DAYS_NUM = re.compile(
    r"(?P<n>[1-7]|[а-яё]+)\s*(?:-?ти\s*)?(?:рабоч\w+\s+)?(?:дн\w*|день|күн\w*)\s+(?:в|на)\s+неделю",
    re.I,
)
# Kazakh: "аптасына алты күн", "аптасына 5 күн"
KK_NUM = {"төрт": 4, "бес": 5, "алты": 6, "жеті": 7}
DAYS_KK = re.compile(r"аптасына\s+(?P<n>[1-7]|төрт|бес|алты|жеті)\s+(?:жұмыс\s+)?күн", re.I)
WEEKDAYS = ["понедельник", "вторник", "сред", "четверг", "пятниц", "суббот", "воскресен"]
DAY_SPAN = re.compile(r"с\s+(понедельник\w*)\s+по\s+(\w+)", re.I)
DATE_RX = re.compile(r"\b(?P<d>[0-3]?\d)\.(?P<m>[01]?\d)\.(?P<y>(?:19|20)\d\d)\b")
TERM_RX = re.compile(
    r"с\s+(?P<a>[0-3]?\d\.[01]?\d\.(?:19|20)\d\d)\s*(?:г\.?|года)?\s*(?:по|до)\s+"
    r"(?P<b>[0-3]?\d\.[01]?\d\.(?:19|20)\d\d)",
    re.I,
)
# the generic question retrieval asks the notebook's laws when a schedule needs a weekly limit
WEEKLY_LIMIT_QUERY = (
    "нормальная продолжительность рабочего времени не должна превышать часов в неделю"
)


@dataclass(frozen=True)
class Schedule:
    start_min: int
    end_min: int
    break_min: int
    days: int | None
    span: tuple[int, int]  # where the working-day phrase is in the text

    @property
    def daily_hours(self) -> float:
        return round((self.end_min - self.start_min - self.break_min) / 60, 2)

    @property
    def weekly_hours(self) -> float | None:
        return None if self.days is None else round(self.daily_hours * self.days, 2)


def _hm(m: int) -> str:
    return f"{m // 60:02d}:{m % 60:02d}"


def _num(x: float) -> str:
    return str(int(x)) if float(x).is_integer() else f"{x:g}"


# Kazakh numbers a break is written with (#390): "түскі үзіліс бір сағат", "жарты сағат"
KK_BREAK = {"бір": 1, "екі": 2, "үш": 3, "он": 10, "жиырма": 20, "отыз": 30, "қырық": 40, "елу": 50}


def _kk_number(words: list[str]) -> tuple[int, int] | None:
    w = words[0].lower() if words else ""
    if w == "жарты" and len(words) > 1 and words[1].lower().startswith("сағ"):
        return 30, 0  # half an hour: minutes, and "сағат" must not multiply it
    return (KK_BREAK[w], 1) if w in KK_BREAK else None


def _break_minutes(text: str) -> int:
    """Minutes of the first break the text mentions; 0 when there is none."""
    m = BREAK_RX.search(text)
    if not m:
        return 0
    window = text[m.end() : m.end() + 90]
    words = [w.group() for w in WORD.finditer(window)]
    for i in range(len(words)):
        kk = _kk_number(words[i:])
        if kk is not None and kk[1] == 0:
            return kk[0]
        num = parse_number(words[i:]) or kk
        if num is None:
            # "час" alone after the break word: one hour
            if words[i].lower().startswith("час"):
                return 60
            continue
        value, used = num
        unit = words[i + used].lower() if i + used < len(words) else ""
        if unit.startswith("мин"):
            return value
        if unit.startswith(("час", "сағ")):
            return value * 60
    return 0


def _days_per_week(text: str) -> int | None:
    low = text.lower()
    for stem, n in DAYS_WORDS.items():
        if stem in low:
            return n
    if kk := DAYS_KK.search(text):
        word = kk.group("n").lower()
        return int(word) if word.isdigit() else KK_NUM[word]
    for m in DAYS_NUM.finditer(text):
        num = parse_number([m.group("n")])
        if num is not None and 1 <= num[0] <= 7:
            return num[0]
    if span := DAY_SPAN.search(text):
        last = span.group(2).lower()
        for i, day in enumerate(WEEKDAYS):
            if last.startswith(day):
                return i + 1
    return None


def _clock_like(m: re.Match[str]) -> bool:
    """ "09:00 – 18:00" and "с 9 до 18 часов" are a working day; "п. 3.1 - 3.4" and
    "с 1 по 5 число" are not."""
    if m.group("m1") or m.group("m2") or "час" in m.group(0).lower():
        return True
    h1, h2 = int(m.group("h1")), int(m.group("h2"))
    words = f" {m.group(0).lower()} "
    return (" до " in words or "дейін" in words) and 5 <= h1 <= 12 and 12 <= h2 <= 23


def find_schedule(text: str) -> Schedule | None:
    """The working day of the contract: the first plausible time range (2–16 hours long)."""
    found = sorted(
        [*TIME_RANGE.finditer(text), *TIME_RANGE_KK.finditer(text)], key=lambda m: m.start()
    )
    for m in found:
        start = int(m.group("h1")) * 60 + int(m.group("m1") or 0)
        end = int(m.group("h2")) * 60 + int(m.group("m2") or 0)
        if not _clock_like(m) or not 120 <= end - start <= 16 * 60:
            continue
        around = text[max(0, m.start() - 200) : m.end() + 200]
        return Schedule(
            start, end, _break_minutes(around), _days_per_week(text), (m.start(), m.end())
        )
    return None


def weekly_limit(chunks: list[Any]) -> tuple[float, Any] | None:
    """A "max N hours per week" limit stated in one of the retrieved norms, with that norm."""
    for c in chunks:
        for kind, lim, _ in limits(c.text):
            if kind == "max" and lim.unit == "hour" and lim.period == "week":
                return float(lim.value), c
    return None


def schedule_calcs(s: Schedule, limit: tuple[float, Any] | None) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    brk = f" − {_hm(s.break_min)}" if s.break_min else ""
    out.append(
        {
            "key": "daily_hours",
            "expr": f"{_hm(s.end_min)} − {_hm(s.start_min)}{brk} = {_num(s.daily_hours)}",
            "value": s.daily_hours,
            "unit": "hour",
        }
    )
    if s.weekly_hours is None:
        return out
    weekly: dict[str, Any] = {
        "key": "weekly_hours",
        "expr": f"{_num(s.daily_hours)} × {s.days} = {_num(s.weekly_hours)}",
        "value": s.weekly_hours,
        "unit": "hour",
    }
    if limit is not None:
        value, chunk = limit
        weekly |= {
            "limit": value,
            "diff": round(s.weekly_hours - value, 2),
            "limit_chunk_id": str(chunk.chunk_id),
            "limit_path": chunk.path,
        }
    out.append(weekly)
    return out


def amount_calcs(clause: str, chunks: list[Any]) -> list[dict[str, Any]]:
    """Each number in the clause next to a comparable limit stated in a retrieved norm."""
    out: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    clause_amounts = amounts(clause)
    for c in chunks[:3]:
        for kind, lim, _ in limits(c.text):
            for a in clause_amounts:
                if not _comparable(lim, a) or (a.phrase, kind) in seen:
                    continue
                seen.add((a.phrase, kind))
                out.append(_vs_limit(a, kind, lim, c))
    return out


def _vs_limit(a: Amount, kind: str, lim: Amount, chunk: Any) -> dict[str, Any]:
    op = "≤" if kind == "max" else "≥"
    ok = a.value <= lim.value if kind == "max" else a.value >= lim.value
    return {
        "key": "amount_vs_limit",
        "expr": f"{a.value} {op} {lim.value} → {'✓' if ok else '✗'}",
        "value": a.value,
        "unit": a.unit,
        "limit": lim.value,
        "limit_kind": kind,
        "diff": a.value - lim.value,
        "ok": ok,
        "phrase": a.phrase,
        "limit_chunk_id": str(chunk.chunk_id),
        "limit_path": chunk.path,
    }


def _parse_date(s: str) -> date | None:
    m = DATE_RX.search(s)
    if not m:
        return None
    try:
        return date(int(m.group("y")), int(m.group("m")), int(m.group("d")))
    except ValueError:
        return None


def term_calcs(clause: str) -> list[dict[str, Any]]:
    """A term "с <date> по <date>": its length in days, and whether the dates are in order."""
    m = TERM_RX.search(clause)
    if not m:
        return []
    a, b = _parse_date(m.group("a")), _parse_date(m.group("b"))
    if a is None or b is None:
        return []
    days = (b - a).days
    return [
        {
            "key": "term_days",
            "expr": f"{b:%d.%m.%Y} − {a:%d.%m.%Y} = {days}",
            "value": days,
            "unit": "day",
            "ok": days > 0,
        }
    ]
