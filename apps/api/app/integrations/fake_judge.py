"""Offline clause judge used when `ZN_LLM_MODE=fake` (CI, E2E, load tests, demos without keys).

It only understands numeric limits — the most common contract violations in labour law:
"не должна превышать 40 часов в неделю" vs "48 часов в неделю", "не может превышать три месяца"
vs "6 месяцев". It says `compliant` only when a clause's number satisfies such a limit, and
`not_covered` for everything it cannot check — it never "approves" text it did not understand.
The live Gemini judge replaces it in dev/prod; this exists so the whole pipeline is testable
deterministically and offline.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

WORD = re.compile(r"\d+|[а-яёәғқңөұүһі]+", re.I)

# stem -> value; matched by prefix, longest first ("сорока" -> 40, "тридцати" -> 30)
_TEENS_TENS = {
    "одиннадцат": 11,
    "двенадцат": 12,
    "тринадцат": 13,
    "четырнадцат": 14,
    "пятнадцат": 15,
    "шестнадцат": 16,
    "семнадцат": 17,
    "восемнадцат": 18,
    "девятнадцат": 19,
    "двадцат": 20,
    "тридцат": 30,
    "сорок": 40,
    "пятьдесят": 50,
    "пятидесят": 50,
    "шестьдесят": 60,
    "шестидесят": 60,
    "семьдесят": 70,
    "семидесят": 70,
    "восемьдесят": 80,
    "восьмидесят": 80,
    "девяност": 90,
    "десят": 10,
}
_UNITS = {
    "один": 1,
    "одна": 1,
    "одно": 1,
    "одн": 1,
    "два": 2,
    "две": 2,
    "двух": 2,
    "двум": 2,
    "три": 3,
    "трех": 3,
    "трёх": 3,
    "трем": 3,
    "четыр": 4,
    "пят": 5,
    "шест": 6,
    "сем": 7,
    "восем": 8,
    "восьм": 8,
    "девят": 9,
}
_UNIT_OF = (
    ("час", "hour"),
    ("календарн", None),
    ("рабоч", None),
    ("дн", "day"),
    ("день", "day"),
    ("месяц", "month"),
    ("недел", "week"),
    ("лет", "year"),
    ("год", "year"),
)
_PERIODS = {"неделю": "week", "день": "day", "сутки": "day", "месяц": "month", "год": "year"}

MAX_MARKERS = re.compile(
    r"не\s+(?:должн\w*|мож\w*)\s+превышать|не\s+(?:может|должн\w*)\s+быть\s+(?:более|больше)"
    r"|не\s+более|не\s+свыше",
    re.I,
)
MIN_MARKERS = re.compile(
    r"не\s+(?:может|должн\w*)\s+быть\s+(?:менее|меньше)|не\s+менее(?:\s+чем)?(?:\s+за)?", re.I
)


@dataclass(frozen=True)
class Amount:
    value: int
    unit: str
    period: str | None
    phrase: str


def _match(tok: str, table: dict[str, int]) -> int | None:
    for stem in sorted(table, key=len, reverse=True):
        if tok.startswith(stem):
            return table[stem]
    return None


def parse_number(tokens: list[str]) -> tuple[int, int] | None:
    """Return (value, tokens consumed) for "48", "сорока", "тридцати шести", "трех"."""
    if not tokens:
        return None
    t0 = tokens[0].lower()
    if t0.isdigit():
        return int(t0), 1
    if t0.startswith("сто"):
        return 100, 1
    tens = _match(t0, _TEENS_TENS)
    if tens is not None:
        if tens >= 20 and len(tokens) > 1 and (u := _match(tokens[1].lower(), _UNITS)) is not None:
            return tens + u, 2
        return tens, 1
    unit = _match(t0, _UNITS)
    return (unit, 1) if unit is not None else None


def _unit(tokens: list[str]) -> tuple[str, int] | None:
    for i, tok in enumerate(tokens[:3]):
        t = tok.lower()
        for stem, unit in _UNIT_OF:
            if t.startswith(stem):
                if unit is None:  # adjective ("календарных"): keep looking
                    break
                return unit, i + 1
        else:
            return None
    return None


def _period(tokens: list[str]) -> str | None:
    """Only directly after the unit: "40 часов в неделю", not a later, unrelated phrase."""
    if len(tokens) >= 2 and tokens[0].lower() in {"в", "за"} and tokens[1].lower() in _PERIODS:
        return _PERIODS[tokens[1].lower()]
    return None


def _amount_at(text: str, pos: int) -> Amount | None:
    window = text[pos : pos + 80]
    if re.match(r"\d+\.", window):  # clause numbering "3.1." is not an amount
        return None
    toks = [(m.group(), m.start()) for m in WORD.finditer(window)]
    words = [t for t, _ in toks]
    num = parse_number(words)
    if num is None:
        return None
    value, used = num
    unit = _unit(words[used:])
    if unit is None:
        return None
    kind, used_u = unit
    end_tok = used + used_u
    period = _period(words[end_tok:])
    last = toks[min(end_tok + (2 if period else 0), len(toks)) - 1]
    phrase = window[toks[0][1] : last[1] + len(last[0])]
    return Amount(value, kind, period, phrase)


def limits(law: str) -> list[tuple[str, Amount, str]]:
    """[("max"|"min", amount, marker phrase)] found in a norm."""
    out = []
    for kind, rx in (("max", MAX_MARKERS), ("min", MIN_MARKERS)):
        for m in rx.finditer(law):
            a = _amount_at(law, m.end())
            if a:
                out.append((kind, a, law[m.start() : m.end()].strip()))
    return out


def amounts(text: str) -> list[Amount]:
    """Every "<number> <unit>" in the text: "48 часов в неделю", "один месяц", "шести месяцев"."""
    found = []
    skip_until = -1
    for m in WORD.finditer(text):
        if m.start() < skip_until:
            continue
        a = _amount_at(text, m.start())
        if a:
            found.append(a)
            skip_until = m.start() + len(a.phrase)
    return found


def _article(path: str) -> str:
    m = re.search(r"(Статья\s+\d+(?:-\d+)?|\d+(?:-\d+)?-бап)", path)
    return f" ({m.group(1)})" if m else ""


def _comparable(lim: Amount, a: Amount) -> bool:
    same_period = a.period == lim.period or not (a.period and lim.period)
    return a.unit == lim.unit and same_period


def _violates(kind: str, lim: Amount, a: Amount) -> bool:
    if not _comparable(lim, a):
        return False
    return a.value > lim.value if kind == "max" else a.value < lim.value


def judge(clause: str, sources: list[tuple[str, str]]) -> tuple[str, list[dict[str, Any]], str]:
    verdict, explanation, quote, _ = judge_with_rewrite(clause, sources)
    return verdict, explanation, quote


def judge_with_rewrite(
    clause: str, sources: list[tuple[str, str]]
) -> tuple[str, list[dict[str, Any]], str, str]:
    """Like `judge`, plus a compliant rewrite: the violating amount replaced by the legal limit."""
    clause_amounts = amounts(clause)
    if not sources or not clause_amounts:
        return "not_covered", [], "", ""
    satisfied: tuple[int, str, str, Amount, Amount] | None = None
    for idx, (path, text) in enumerate(sources[:3], start=1):
        for kind, lim, marker in limits(text):
            for a in clause_amounts:
                if _violates(kind, lim, a):
                    explanation = (
                        f"В пункте указано «{a.phrase}», а норма{_article(path)} устанавливает: "
                        f"«{marker} {lim.phrase}»."
                    )
                    rewrite = clause.replace(a.phrase, lim.phrase, 1)
                    return "conflict", [{"text": explanation, "sources": [idx]}], a.phrase, rewrite
                if satisfied is None and _comparable(lim, a):
                    satisfied = (idx, path, marker, lim, a)
    if satisfied is None:
        return "not_covered", [], "", ""
    idx, path, marker, lim, a = satisfied
    note = f"«{a.phrase}» укладывается в норму{_article(path)}: «{marker} {lim.phrase}»."
    return "compliant", [{"text": note, "sources": [idx]}], "", ""
