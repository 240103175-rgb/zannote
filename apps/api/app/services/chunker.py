"""Structure-aware chunker for Kazakhstan legal texts (ru + kk).

Recognises:
  Глава 5. / 5-тарау.             -> chapter
  Статья 52. / 52-бап.            -> article (primary unit of citation)
  1. ... (paragraph / тармақ)     -> paragraph, used to split long articles
Each chunk keeps a human-readable `path` ("Глава 5 > Статья 52 > п. 1") and the exact
character span in the source text, so the UI can highlight what was cited.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from itertools import pairwise

CHAPTER_RE = re.compile(r"^\s*(?:Глава\s+(?P<ru>\d+)|(?P<kk>\d+)-тарау)\.?", re.MULTILINE)
ARTICLE_RE = re.compile(
    r"^\s*(?:Статья\s+(?P<ru>\d+(?:-\d+)?)|(?P<kk>\d+(?:-\d+)?)-бап)\.", re.MULTILINE
)
PARAGRAPH_RE = re.compile(r"^\s*(?P<n>\d{1,3})\.\s+\S", re.MULTILINE)

MAX_CHARS = 1800
MIN_CHARS = 40


@dataclass(frozen=True)
class ChunkDraft:
    ord: int
    path: str
    text: str
    char_start: int
    char_end: int


def _label(m: re.Match[str], ru: str, kk: str) -> str:
    if m.group("ru"):
        return f"{ru} {m.group('ru')}"
    return f"{m.group('kk')}-{kk}"


def _chapter_at(text: str, pos: int) -> str | None:
    last: str | None = None
    for m in CHAPTER_RE.finditer(text, 0, pos):
        last = _label(m, "Глава", "тарау")
    return last


def _split_long(text: str, start: int, end: int, prefix: str) -> list[tuple[str, int, int]]:
    """Split an over-long article on paragraph boundaries, falling back to hard windows."""
    if end - start <= MAX_CHARS:
        return [(prefix, start, end)]
    body = text[start:end]
    marks = [m.start() for m in PARAGRAPH_RE.finditer(body)]
    pieces: list[tuple[str, int, int]] = []
    if len(marks) >= 2:
        bounds = [*marks, len(body)]
        for i, (a, b) in enumerate(pairwise(bounds)):
            seg_start = 0 if i == 0 else a  # keep the article heading with п. 1
            n = PARAGRAPH_RE.match(body, a)
            label = f"{prefix} > п. {n.group('n')}" if n else prefix
            pieces.append((label, start + seg_start, start + b))
    else:
        pieces = [(prefix, start, end)]
    out: list[tuple[str, int, int]] = []
    for label, a, b in pieces:
        while b - a > MAX_CHARS:
            cut = text.rfind(" ", a, a + MAX_CHARS)
            cut = cut if cut > a + MIN_CHARS else a + MAX_CHARS
            out.append((label, a, cut))
            a = cut
        out.append((label, a, b))
    return out


def _fallback_windows(text: str) -> list[tuple[str, int, int]]:
    spans: list[tuple[str, int, int]] = []
    a = 0
    part = 1
    while a < len(text):
        b = min(len(text), a + MAX_CHARS)
        if b < len(text):
            nl = text.rfind("\n", a + MIN_CHARS, b)
            b = nl if nl != -1 else b
        spans.append((f"Фрагмент {part}", a, b))
        a, part = b, part + 1
    return spans


def chunk_legal_text(text: str) -> list[ChunkDraft]:
    articles = list(ARTICLE_RE.finditer(text))
    spans: list[tuple[str, int, int]] = []
    if not articles:
        spans = _fallback_windows(text)
    else:
        if articles[0].start() > MIN_CHARS:
            spans.append(("Преамбула", 0, articles[0].start()))
        for i, m in enumerate(articles):
            end = articles[i + 1].start() if i + 1 < len(articles) else len(text)
            # a chapter heading between two articles opens the next one, not the tail of this one
            next_chapter = CHAPTER_RE.search(text, m.end(), end)
            if next_chapter is not None:
                end = next_chapter.start()
            chapter = _chapter_at(text, m.start())
            label = _label(m, "Статья", "бап")
            prefix = f"{chapter} > {label}" if chapter else label
            spans.extend(_split_long(text, m.start(), end, prefix))
    drafts: list[ChunkDraft] = []
    for path, a, b in spans:
        # trim whitespace but keep exact offsets
        while a < b and text[a].isspace():
            a += 1
        while b > a and text[b - 1].isspace():
            b -= 1
        if b - a >= MIN_CHARS or (b > a and not drafts):
            drafts.append(ChunkDraft(len(drafts), path, text[a:b], a, b))
    return drafts
