"""Clause-aligned comparison of two contract texts (#352).

Clauses are paired by their number first ("2.1" with "2.1"), then the rest by wording
similarity. For each changed pair the code lists what moved in the numbers a lawyer checks
first: amounts, dates, durations, plain numbers, and whether obligation, penalty or termination
language appeared or disappeared. Everything here is deterministic; no model is asked.
"""

from __future__ import annotations

import re
from collections import Counter
from difflib import SequenceMatcher

from app.schemas import CompareChange, CompareClause, CompareOut
from app.services.clauses import Clause, split_contract

SUMMARY_KEYS = ("same", "changed", "added", "removed", "significant")
SUMMARY_KEYS = ("same", "changed", "added", "removed", "significant")
PAIR_MIN = 0.45  # below this two unnumbered clauses are "removed" + "added", not "changed"
NUM_HEAD = re.compile(r"^\s*(\d{1,3}(?:\.\d{1,3}){0,3})\.?\s")

AMOUNT = re.compile(
    r"\d[\d\s ]*(?:[.,]\d+)?\s*(?:тенге|тг\.?|₸|теңге|руб\w*|долл\w*|\$|usd|kzt|мрп|%)",
    re.I,
)
DATE = re.compile(r"\b[0-3]?\d\.[01]?\d\.(?:19|20)\d\d\b")
DURATION = re.compile(
    r"\b\d+\s*(?:календарн\w+\s+|рабоч\w+\s+)?(?:дн\w*|день|месяц\w*|лет|год\w*|недел\w*|"
    r"час\w*|күн\w*|ай\b|жыл\w*|сағат\w*)",
    re.I,
)
NUMBER = re.compile(r"\b\d+(?:[.,]\d+)?\b")
FLAGS = {
    "obligation": re.compile(r"обязан|обязуется|не вправе|запрещ|міндетті|тиіс", re.I),
    "penalty": re.compile(r"штраф|неустойк|пен[ия]|удержан|айыппұл|өсімпұл", re.I),
    "termination": re.compile(r"расторж|расторг|прекращ|увольн|бұзу|тоқтат", re.I),
}


def _number(c: Clause) -> str | None:
    m = NUM_HEAD.match(c.text)
    return m.group(1) if m else None


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip().lower()


def similarity(a: str, b: str) -> float:
    return SequenceMatcher(None, _norm(a), _norm(b), autojunk=False).ratio()


def _tokens(rx: re.Pattern[str], text: str) -> Counter[str]:
    return Counter(_norm(m.group(0)) for m in rx.finditer(text))


def _strip(rx: re.Pattern[str], text: str) -> str:
    return rx.sub(" ", text)


def changes(left: str, right: str) -> list[CompareChange]:
    """What moved between two wordings of one clause, most specific kind first."""
    out: list[CompareChange] = []
    a, b = left, right
    for kind, rx in (("amount", AMOUNT), ("date", DATE), ("duration", DURATION)):
        before, after = _tokens(rx, a), _tokens(rx, b)
        out += _diff(kind, before, after)
        a, b = _strip(rx, a), _strip(rx, b)
    out += _diff("number", _tokens(NUMBER, a), _tokens(NUMBER, b))
    for kind, rx in FLAGS.items():
        had, has = bool(rx.search(left)), bool(rx.search(right))
        if had != has:
            word = rx.search(left) or rx.search(right)
            text = word.group(0) if word else None
            out.append(
                CompareChange(kind=kind, before=text if had else None, after=text if has else None)
            )
    return out


def _diff(kind: str, before: Counter[str], after: Counter[str]) -> list[CompareChange]:
    gone = sorted((before - after).elements())
    new = sorted((after - before).elements())
    pairs = max(len(gone), len(new))
    return [
        CompareChange(
            kind=kind,
            before=gone[i] if i < len(gone) else None,
            after=new[i] if i < len(new) else None,
        )
        for i in range(pairs)
    ]


def _best(c: Clause, right: list[Clause], used: set[int]) -> Clause | None:
    best, score = None, PAIR_MIN
    for r in right:
        if r.ord not in used and (s := similarity(c.text, r.text)) >= score:
            best, score = r, s
    return best


def _pair(left: list[Clause], right: list[Clause]) -> list[tuple[Clause | None, Clause | None]]:
    by_num = {n: c for c in right if (n := _number(c))}
    used: set[int] = set()
    pairs: dict[int, Clause] = {}
    for c in left:
        match = by_num.get(_number(c) or "")
        if match is not None and match.ord not in used:
            pairs[c.ord] = match
            used.add(match.ord)
    for c in left:  # the rest: best wording match
        if c.ord not in pairs and (best := _best(c, right, used)) is not None:
            pairs[c.ord] = best
            used.add(best.ord)
    out: list[tuple[Clause | None, Clause | None]] = [(c, pairs.get(c.ord)) for c in left]
    out += [(None, r) for r in right if r.ord not in used]
    return out


def _row(a: Clause | None, b: Clause | None) -> CompareClause:
    if a is None or b is None:
        only = a or b
        assert only is not None
        return CompareClause(
            status="removed" if b is None else "added",
            left_path=a.path if a else None,
            right_path=b.path if b else None,
            left=a.text if a else None,
            right=b.text if b else None,
            similarity=0.0,
            significant=True,
        )
    sim = similarity(a.text, b.text)
    if _norm(a.text) == _norm(b.text):
        return CompareClause(
            status="same",
            left_path=a.path,
            right_path=b.path,
            left=a.text,
            right=b.text,
            similarity=1.0,
        )
    found = changes(a.text, b.text)
    return CompareClause(
        status="changed",
        left_path=a.path,
        right_path=b.path,
        left=a.text,
        right=b.text,
        similarity=round(sim, 3),
        changes=found,
        significant=bool(found) or sim < 0.8,
    )


def compare(left_title: str, left: str, right_title: str, right: str) -> CompareOut:
    rows = [_row(a, b) for a, b in _pair(split_contract(left), split_contract(right))]
    summary: Counter[str] = Counter(r.status for r in rows)
    summary["significant"] = sum(r.significant for r in rows)
    return CompareOut(
        left_title=left_title,
        right_title=right_title,
        clauses=rows,
        summary={k: summary.get(k, 0) for k in SUMMARY_KEYS},
    )
