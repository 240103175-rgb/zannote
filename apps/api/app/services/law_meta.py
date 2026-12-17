"""Legal status of an article, read from the official text itself (#356).

Texts from adilet.zan.kz carry their own history: a repealed article is left as a stub
("Статья 12. Исключена Законом РК от 04.07.2018 № 171-VI") and amended articles carry footnotes
("Сноска. Статья 68 с изменениями, внесенными Законом РК от 04.07.2018 № 171-VI ..."). We read
those markers; we never guess. An article without markers is "no marks found", not "in force".

The date a text was loaded into ZanNote is a different thing (`synced_at`) and is never shown as
the law's effective date.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date

DATE = re.compile(r"\b(\d{2})\.(\d{2})\.(\d{4})\b")
# the article heading itself says it is gone ("Статья 12. Исключена …", "… утратила силу …")
REPEALED = re.compile(
    r"^\s*(?:Статья|Бап|Article)?\s*[\d\-.]*\s*[.:]?\s*"
    r"(?:исключен[аоы]?\b|утратил[аои]?\s+силу|алып\s+тасталды|күшін\s+жойды)",
    re.I,
)
FOOTNOTE = re.compile(r"(?:Сноска|Ескерту)\s*\.(.{0,600}?)(?:\n|$)", re.I | re.S)


@dataclass(frozen=True)
class ArticleMeta:
    repealed: bool
    amended_on: date | None  # the latest date named in the article's official footnotes


def _dates(text: str) -> list[date]:
    out: list[date] = []
    for d, m, y in DATE.findall(text):
        try:
            out.append(date(int(y), int(m), int(d)))
        except ValueError:
            continue
    return out


def article_meta(text: str, path: str = "") -> ArticleMeta:
    body = text.strip()
    # the chunk may start with the article heading; strip the path so "Статья 5. Исключена" matches
    head = body[len(path) :] if path and body.startswith(path) else body
    repealed = bool(REPEALED.match(head[:200])) or bool(REPEALED.match(body[:200]))
    dates = [d for note in FOOTNOTE.findall(body) for d in _dates(note)]
    return ArticleMeta(repealed=repealed, amended_on=max(dates) if dates else None)
