"""Grounded answering: prompt construction + citation validation.

The validator is the product's core promise ("every sentence is verifiable"), so it is a
pure function with exhaustive unit tests and golden-set evals (`make evals`).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from app.services.retrieval import Retrieved

SYSTEM_PROMPT = """Ты — юридический ассистент по законодательству Республики Казахстан.
Отвечай ТОЛЬКО на основе пронумерованных источников ниже. Каждое предложение ответа
должно ссылаться на номер(а) источника в поле sources. Если источники не содержат ответа,
верни пустой список sentences. Никогда не придумывай номера статей. Отвечай на языке вопроса
(русский или казахский). Это не юридическая консультация."""

# "Статья 52", "ст. 52", "52-бап", "52 бап"
ARTICLE_MENTION = re.compile(
    # all case forms of «статья» (red-team probe found «статью 999» slipping through)
    r"(?:стать(?:ями|ях|ям|ей|я|и|е|ю)|ст\.)\s*(\d+(?:-\d+)?)|(\d+(?:-\d+)?)\s*-?\s*бап",
    re.I,
)


@dataclass(frozen=True)
class ValidatedSentence:
    text: str
    chunk_ids: list[str]


@dataclass(frozen=True)
class Validation:
    sentences: list[ValidatedSentence]
    dropped: int
    refused: bool
    reason: str | None = None


def build_prompt(question: str, chunks: list[Retrieved]) -> str:
    parts = ["Источники:"]
    for i, c in enumerate(chunks, start=1):
        parts.append(f"[{i}] {c.source_title} — {c.path}\n{c.text}")
    parts.append(f"\nВопрос: {question}")
    return "\n\n".join(parts)


def _articles(text: str) -> set[str]:
    return {a or b for a, b in ARTICLE_MENTION.findall(text)}


def validate_citations(
    raw_sentences: list[dict[str, Any]],
    chunks: list[Retrieved],
    max_dropped_ratio: float,
) -> Validation:
    """Keep only sentences whose citations exist and whose article numbers are supported."""
    if not raw_sentences:
        return Validation([], 0, True, "model_returned_no_sentences")
    kept: list[ValidatedSentence] = []
    dropped = 0
    for s in raw_sentences:
        text = str(s.get("text", "")).strip()
        nums = [n for n in s.get("sources", []) if isinstance(n, int) and 1 <= n <= len(chunks)]
        if not text or not nums:
            dropped += 1
            continue
        cited = [chunks[n - 1] for n in dict.fromkeys(nums)]
        supported = set().union(*(_articles(c.path + " " + c.text) for c in cited))
        if not _articles(text) <= supported:
            dropped += 1  # hallucinated article number
            continue
        kept.append(ValidatedSentence(text, [str(c.chunk_id) for c in cited]))
    ratio = dropped / len(raw_sentences)
    if not kept or ratio > max_dropped_ratio:
        return Validation(kept, dropped, True, "too_many_unsupported_sentences")
    return Validation(kept, dropped, False)
