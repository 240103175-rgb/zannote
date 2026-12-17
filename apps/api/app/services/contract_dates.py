"""Dates a contract states about itself (#398): when it was signed and when it starts.

Read straight from the contract text, never guessed: a date that is not written is None.
The studio compares them with the date an article was last amended (from the article's
official footnotes) to say "this article changed after the contract was signed". ZanNote
keeps only the current wording of a law, so it never shows an older wording as if it had it.
"""

from __future__ import annotations

import re
from datetime import date

MONTHS = {
    # ru (genitive) and kk month names, by their stems
    "январ": 1, "феврал": 2, "март": 3, "апрел": 4, "ма": 5, "июн": 6,
    "июл": 7, "август": 8, "сентябр": 9, "октябр": 10, "ноябр": 11, "декабр": 12,
    "қаңтар": 1, "ақпан": 2, "наурыз": 3, "сәуір": 4, "мамыр": 5, "маусым": 6,
    "шілде": 7, "тамыз": 8, "қыркүйек": 9, "қазан": 10, "қараша": 11, "желтоқсан": 12,
}  # fmt: skip
_MONTH = r"(?P<mon>[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]+)"
NUMERIC = r"(?P<d>[0-3]?\d)\.(?P<m>[01]?\d)\.(?P<y>(?:19|20)\d\d)"
WORDS_RU = r"«?(?P<d>[0-3]?\d)»?\s+" + _MONTH + r"\s+(?P<y>(?:19|20)\d\d)"
WORDS_KK = r"(?P<y>(?:19|20)\d\d)\s*(?:ж\.|жылғы)\s+«?(?P<d>[0-3]?\d)»?\s+" + _MONTH
# the clause that says when the contract starts to apply
START = re.compile(
    r"(?:вступает\s+в\s+силу|действует|приступает\s+к\s+(?:работе|исполнению)"
    r"|күшіне\s+енеді|жұмысқа\s+кіріс\w*)",
    re.I,
)
HEAD_CHARS = 600  # a contract names its own date in the heading, next to the city


def _month(word: str) -> int | None:
    w = word.lower()
    if w.startswith("ма") and not w.startswith(("мар", "мам", "мау")):
        return 5  # мая / май
    for stem, n in MONTHS.items():
        if stem != "ма" and w.startswith(stem):
            return n
    return None


def _date(m: re.Match[str]) -> date | None:
    groups = {k: v for k, v in m.groupdict().items() if v}
    month = int(groups["m"]) if "m" in groups else _month(groups.get("mon", ""))
    if month is None:
        return None
    try:
        return date(int(groups["y"]), month, int(groups["d"]))
    except ValueError:
        return None


def _first_date(text: str) -> date | None:
    for m in _iter(text):
        if (d := _date(m)) is not None:
            return d
    return None


def _last_date(text: str) -> date | None:
    dates = [d for m in _iter(text) if (d := _date(m)) is not None]
    return dates[-1] if dates else None


def _iter(text: str) -> list[re.Match[str]]:
    # the three forms share group names, so each is matched on its own
    out: list[re.Match[str]] = []
    for rx in (NUMERIC, WORDS_RU, WORDS_KK):
        out.extend(re.finditer(rx, text, re.I))
    return sorted(out, key=lambda m: m.start())


def contract_dates(text: str) -> dict[str, date | None]:
    """{"signed_on": the date in the contract's heading, "starts_on": the start date}."""
    signed = _first_date(text[:HEAD_CHARS])
    starts = None
    for m in START.finditer(text):
        # ru names the date after the verb ("вступает в силу с 01.04.2026"),
        # kk before it ("2026 жылғы 10 мамыр күшіне енеді")
        after = _first_date(text[m.end() : m.end() + 40])
        kk = m.group(0).lower().startswith(("күшіне", "жұмысқа"))
        starts = after or (_last_date(text[max(0, m.start() - 40) : m.start()]) if kk else None)
        if starts is not None:
            break
    return {"signed_on": signed, "starts_on": starts}
