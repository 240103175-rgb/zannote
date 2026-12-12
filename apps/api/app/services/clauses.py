"""Split a contract into reviewable clauses, keeping exact character offsets.

Contracts in Kazakhstan are numbered hierarchically:

    2. Рабочее время                     <- section heading (has children)
    2.1. Продолжительность ... 48 часов  <- clause (leaf) -> reviewed
    2.2. ...

Leaves are reviewed; headings become the clause's context path ("2. Рабочее время > п. 2.1").
Unnumbered contracts fall back to paragraphs. Offsets always index the original text, so the
UI can show the clause exactly as it appears in the document.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

# "1.", "1.1.", "2.3.4" (with or without the trailing dot) at the start of a line
NUMBER_RE = re.compile(r"^[ \t]*(?P<n>\d{1,3}(?:\.\d{1,3}){0,3})\.?[ \t]+(?=\S)", re.MULTILINE)
ARTICLE_RE = re.compile(r"^[ \t]*(?:Статья|Пункт)\s+(?P<n>\d{1,3})\.?", re.MULTILINE)
MIN_CLAUSE_CHARS = 15
MAX_CLAUSE_CHARS = 1500
HEADING_MAX_CHARS = 90


@dataclass(frozen=True)
class Clause:
    ord: int
    path: str
    text: str
    char_start: int
    char_end: int


def _trim(text: str, a: int, b: int) -> tuple[int, int]:
    while a < b and text[a].isspace():
        a += 1
    while b > a and text[b - 1].isspace():
        b -= 1
    return a, b


def _first_line(text: str, a: int, b: int) -> str:
    nl = text.find("\n", a, b)
    return text[a : nl if nl != -1 else b].strip()


def _is_heading(line: str, number: str, child_numbers: set[str]) -> bool:
    """A numbered line is a heading if it has sub-items and reads like a title."""
    has_children = any(c.startswith(number + ".") for c in child_numbers)
    titleish = len(line) <= HEADING_MAX_CHARS and not line.rstrip().endswith((".", ";", ":"))
    return has_children and (titleish or line.count(" ") <= 6)


def _numbered(text: str) -> list[Clause]:
    marks = list(NUMBER_RE.finditer(text))
    if len(marks) < 2:
        marks = list(ARTICLE_RE.finditer(text))
    if len(marks) < 2:
        return []
    numbers = {m.group("n") for m in marks}
    headings: dict[str, str] = {}
    clauses: list[Clause] = []
    for i, m in enumerate(marks):
        end = marks[i + 1].start() if i + 1 < len(marks) else len(text)
        a, b = _trim(text, m.start(), end)
        number = m.group("n")
        line = _first_line(text, a, b)
        if _is_heading(line, number, numbers):
            headings[number] = line
            continue
        parents = [headings[p] for p in _ancestors(number) if p in headings]
        label = f"п. {number}"
        path = " > ".join([*parents, label])
        clauses.extend(_cap(text, a, b, path))
    return clauses


def _ancestors(number: str) -> list[str]:
    parts = number.split(".")
    return [".".join(parts[:k]) for k in range(1, len(parts))]


def _cap(text: str, a: int, b: int, path: str) -> list[Clause]:
    """Very long clauses are split on sentence boundaries so each judgement stays focused."""
    out: list[Clause] = []
    part = 1
    while b - a > MAX_CLAUSE_CHARS:
        cut = max(
            text.rfind(". ", a, a + MAX_CLAUSE_CHARS), text.rfind("; ", a, a + MAX_CLAUSE_CHARS)
        )
        cut = cut + 1 if cut > a + MIN_CLAUSE_CHARS else a + MAX_CLAUSE_CHARS
        out.append(Clause(0, f"{path} (часть {part})", text[a:cut], a, cut))
        a, _ = _trim(text, cut, b)
        part += 1
    suffix = f" (часть {part})" if part > 1 else ""
    out.append(Clause(0, path + suffix, text[a:b], a, b))
    return out


def _paragraphs(text: str) -> list[Clause]:
    clauses: list[Clause] = []
    pos = 0
    for n, block in enumerate(re.split(r"\n\s*\n", text), start=1):
        start = text.find(block, pos)
        pos = start + len(block)
        a, b = _trim(text, start, pos)
        clauses.extend(_cap(text, a, b, f"Абзац {n}"))
    return clauses


def split_contract(text: str) -> list[Clause]:
    raw = _numbered(text) or _paragraphs(text)
    kept = [c for c in raw if len(c.text.strip()) >= MIN_CLAUSE_CHARS]
    return [Clause(i, c.path, c.text, c.char_start, c.char_end) for i, c in enumerate(kept)]
