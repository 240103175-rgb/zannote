"""Legal reasoning layered on a clause verdict (#346): severity, category, confidence,
deterministic calculations, and missing provisions backed by the notebook's own laws.

Everything here is a pure function of the clause, the retrieved norms and the model's
optional fields, so it is unit-tested without a database or a model. The model may suggest a
severity or a category; the code decides, and arithmetic is never left to the model.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from app.integrations.gemini import Judgement
from app.models import Verdict
from app.services import contract_math as cm
from app.services.contract_intel import Topic, draft_for, placeholders, requires
from app.services.retrieval import Retrieved

SEVERITIES = ("critical", "high", "medium", "low", "none", "info", "verify")
CATEGORIES = (
    "working_time",
    "pay",
    "leave",
    "probation",
    "termination",
    "liability",
    "confidentiality",
    "ip",
    "payment",
    "term",
    "dispute",
    "personal_data",
    "missing",
    "internal",
    "skipped",
    "other",
)
_CATEGORY_WORDS: tuple[tuple[str, str], ...] = (
    (
        "working_time",
        r"рабоч\w+\s+врем|сверхуроч|час\w*\s+в\s+(?:день|неделю)|\d{1,2}[:.]\d{2}|жұмыс уақыт",
    ),
    ("leave", r"отпуск|демалыс"),
    ("probation", r"испытательн|сынақ"),
    ("pay", r"заработн|оклад|преми|жалақы|еңбекақы"),
    ("termination", r"расторж|прекращ|увольн|бұзу"),
    ("liability", r"штраф|неустойк|пен[ия]|удерж|ответственност|айыппұл"),
    ("confidentiality", r"конфиденциальн|коммерческ\w+\s+тайн|неразглашен|құпия"),
    ("ip", r"интеллектуальн|авторск|исключительн\w+\s+прав"),
    ("payment", r"оплат|платеж|стоимост|цена|төлем"),
    ("dispute", r"спор|арбитраж|суд\b|дау"),
    ("personal_data", r"персональн\w+\s+данн|дербес"),
    ("term", r"срок\w*\s+действия|вступает\s+в\s+силу|мерзім"),
)


def guess_category(text: str) -> str:
    for key, rx in _CATEGORY_WORDS:
        if re.search(rx, text, re.I):
            return key
    return "other"


@dataclass
class Reasoning:
    verdict: Verdict
    severity: str
    category: str
    confidence: str | None
    consequences: str | None = None
    needs_info: str | None = None
    calculations: list[dict[str, Any]] = field(default_factory=list)
    explanation: list[dict[str, Any]] | None = None  # set when arithmetic overrides the model


def _ratio(calcs: list[dict[str, Any]]) -> float:
    worst = 0.0
    for c in calcs:
        lim, diff = c.get("limit"), c.get("diff")
        if lim and diff is not None and c.get("ok") is not True:
            worst = max(worst, abs(float(diff)) / abs(float(lim)))
    return worst


def default_severity(verdict: Verdict, model: str | None, calcs: list[dict[str, Any]]) -> str:
    if verdict == Verdict.conflict:
        if _ratio(calcs) >= 0.5 or model == "critical":
            return "critical"
        return model if model in ("high", "medium", "low") else "high"
    return {Verdict.compliant: "none", Verdict.not_covered: "info"}.get(verdict, "verify")


def _hours(x: float) -> str:
    return f"{x:g}".replace(".", ",")


def schedule_override(
    clause: str, chunks: list[Retrieved], extra: list[Retrieved]
) -> Reasoning | None:
    """Weekly hours computed from the clause's schedule exceed a limit stated in a norm."""
    s = cm.find_schedule(clause)
    if s is None:
        return None
    limit = cm.weekly_limit(chunks) or cm.weekly_limit(extra)
    calcs = cm.schedule_calcs(s, limit)
    weekly = next((c for c in calcs if c["key"] == "weekly_hours"), None)
    if not weekly or "limit" not in weekly or weekly["diff"] <= 0:
        return Reasoning(Verdict.not_covered, "info", "working_time", None, calculations=calcs)
    text = (
        f"По графику пункта {_hours(s.daily_hours)} ч в день × {s.days} дн. = "
        f"{_hours(weekly['value'])} ч в неделю, а норма допускает не более "
        f"{_hours(weekly['limit'])} ч в неделю: превышение {_hours(weekly['diff'])} ч."
    )
    return Reasoning(
        Verdict.conflict,
        "critical" if weekly["diff"] / weekly["limit"] >= 0.25 else "high",
        "working_time",
        "high",
        consequences="Часы сверх нормы — это сверхурочная работа: она требует согласия работника, "
        "ограничена законом и оплачивается в повышенном размере.",
        calculations=calcs,
        explanation=[{"text": text, "chunk_ids": [weekly["limit_chunk_id"]]}],
    )


def _model_extra(j: Judgement | None) -> dict[str, str]:
    return j.extra if j is not None else {}


def reason(
    verdict: Verdict,
    clause: str,
    chunks: list[Retrieved],
    j: Judgement | None,
    extra_chunks: list[Retrieved] | None = None,
) -> Reasoning:
    """Severity, category, confidence and calculations for one clause verdict."""
    ex = _model_extra(j)
    override = schedule_override(clause, chunks, extra_chunks or [])
    if override is not None and override.verdict == Verdict.conflict:
        return override
    calcs = (override.calculations if override else []) + cm.amount_calcs(clause, chunks)
    calcs += cm.term_calcs(clause)
    category = ex.get("category") if ex.get("category") in CATEGORIES else guess_category(clause)
    out = Reasoning(
        verdict,
        default_severity(verdict, ex.get("severity"), calcs),
        category or "other",
        _confidence(verdict, ex.get("confidence"), calcs),
        consequences=ex.get("consequences") if verdict == Verdict.conflict else None,
        needs_info=ex.get("needs_info"),
        calculations=calcs,
    )
    if any(c["key"] == "term_days" and not c["ok"] for c in calcs):
        out.category, out.severity = "internal", "high"
        out.consequences = "Дата окончания срока не позже даты начала: срок договора не определён."
    return out


def _confidence(verdict: Verdict, model: str | None, calcs: list[dict[str, Any]]) -> str | None:
    if verdict not in (Verdict.conflict, Verdict.compliant):
        return None
    if any("limit" in c for c in calcs):
        return "high"
    return model if model in ("high", "medium", "low") else "medium"


@dataclass(frozen=True)
class Missing:
    topic: str
    chunk: Retrieved
    explanation: str
    draft: str
    needs_info: str


def find_missing(topic: Topic, contract_text: str, chunks: list[Retrieved]) -> Missing | None:
    """A provision the contract lacks, reported only if a retrieved norm requires it."""
    norm = next((c for c in chunks if requires(c.text, topic)), None)
    if norm is None:
        return None
    draft = draft_for(topic, contract_text)
    return Missing(
        topic.key,
        norm,
        f"Норма ({norm.path}) требует, чтобы договор содержал "
        f"это условие; в договоре оно не найдено.",
        draft,
        "; ".join(placeholders(draft)),
    )
