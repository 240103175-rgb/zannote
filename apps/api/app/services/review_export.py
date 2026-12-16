"""Export center (#346): the corrected contract (DOCX), the review report (DOCX) and a CSV.

Everything is built from what the review stored: no new model call, no number that is not in
a finding. The report says plainly that it is an AI-assisted analysis, not legal advice.
"""

from __future__ import annotations

import csv
import io
import re

from docx import Document
from docx.enum.text import WD_COLOR_INDEX
from docx.shared import Pt, RGBColor

from app.schemas import FindingOut, ReviewDetailOut

DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
CSV_MIME = "text/csv; charset=utf-8"
VERDICT_RU = {
    "conflict": "Противоречит закону",
    "compliant": "Соответствует",
    "not_covered": "Нет нормы в источниках",
    "unchecked": "Не проверен",
}
DECISION_RU = {
    "open": "Ожидает решения",
    "accepted": "Принято",
    "dismissed": "Отклонено",
    "edited": "Отредактировано",
    "deferred": "Отложено",
    "verify": "Требует проверки",
}
SEVERITY_RU = {
    "critical": "Критично",
    "high": "Высокий риск",
    "medium": "Средний риск",
    "low": "Низкий риск",
    "none": "Нет риска",
    "info": "Справочно",
    "verify": "Нужна проверка",
}
DISCLAIMER = (
    "Анализ подготовлен ZanNote с помощью ИИ по нормам, загруженным в блокнот. Это не "
    "юридическая консультация: проверьте выводы с юристом перед подписанием."
)
UNSAFE = re.compile(r"[^\w\- .]+", re.U)


def filename(title: str, suffix: str, ext: str) -> str:
    base = UNSAFE.sub("", title).strip()[:80] or "contract"
    return f"{base} — {suffix}.{ext}"


def _bytes(doc: object) -> bytes:
    buf = io.BytesIO()
    doc.save(buf)  # type: ignore[attr-defined]
    return buf.getvalue()


def draft_docx(title: str, text: str) -> bytes:
    """The working draft as a clean Word document, one paragraph per line."""
    doc = Document()
    doc.styles["Normal"].font.size = Pt(11)
    doc.add_heading(title, level=1)
    for line in text.splitlines():
        doc.add_paragraph(line)
    return _bytes(doc)


def _citations(f: FindingOut) -> list[str]:
    seen: list[str] = []
    for s in f.explanation:
        for c in s.citations:
            ref = f"{c.source_title} — {c.path}"
            if ref not in seen:
                seen.append(ref)
    return seen


def _finding(doc: object, f: FindingOut) -> None:
    head = doc.add_paragraph()  # type: ignore[attr-defined]
    run = head.add_run(f"{f.path or '—'} · {VERDICT_RU[f.verdict.value]}")
    run.bold = True
    meta = [SEVERITY_RU.get(f.severity or "", ""), DECISION_RU.get(f.decision, f.decision)]
    head.add_run("  " + " · ".join(m for m in meta if m)).italic = True
    if f.clause_text:
        doc.add_paragraph(f.clause_text[:1500], style="Quote")  # type: ignore[attr-defined]
    for s in f.explanation:
        doc.add_paragraph(s.text, style="List Bullet")  # type: ignore[attr-defined]
    for c in f.calculations:
        doc.add_paragraph(f"Расчёт: {c.expr}", style="List Bullet")  # type: ignore[attr-defined]
    if f.consequences:
        doc.add_paragraph(f"Последствия: {f.consequences}")  # type: ignore[attr-defined]
    wording = f.edited_text if f.decision == "edited" else f.suggestion
    if wording:
        p = doc.add_paragraph()  # type: ignore[attr-defined]
        p.add_run("Предлагаемая редакция: ").bold = True
        r = p.add_run(wording)
        r.font.highlight_color = WD_COLOR_INDEX.BRIGHT_GREEN
    refs = _citations(f)
    if refs:
        p = doc.add_paragraph("Нормы: " + "; ".join(refs))  # type: ignore[attr-defined]
        p.runs[0].font.color.rgb = RGBColor(0x0B, 0x6E, 0x4F)
    if f.note:
        doc.add_paragraph(f"Заметка: {f.note}")  # type: ignore[attr-defined]


def report_docx(r: ReviewDetailOut) -> bytes:
    doc = Document()
    doc.styles["Normal"].font.size = Pt(10.5)
    doc.add_heading(f"Отчёт о проверке: {r.source_title}", level=1)
    doc.add_paragraph(DISCLAIMER).runs[0].italic = True
    doc.add_paragraph(
        f"Пунктов проверено: {r.clause_done} из {r.clause_total}. Противоречий: {r.conflicts}. "
        f"Недостающих условий: {r.missing}. Соответствуют: {r.compliant}. "
        f"Нет нормы: {r.not_covered}. Не проверено: {r.unchecked}."
    )
    doc.add_paragraph(
        f"Режим: {r.mode}. Позиция: {r.perspective}. Тип договора: {r.contract_type or '—'}."
    )
    order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    issues = [f for f in r.findings if f.verdict.value == "conflict"]
    issues.sort(key=lambda f: (order.get(f.severity or "", 9), f.ord))
    doc.add_heading("Проблемы", level=2)
    if not issues:
        doc.add_paragraph("Противоречий с нормами блокнота не найдено.")
    for f in issues:
        _finding(doc, f)
    rest = [f for f in r.findings if f.verdict.value != "conflict"]
    if rest:
        doc.add_heading("Остальные пункты", level=2)
        for f in rest:
            _finding(doc, f)
    return _bytes(doc)


CSV_HEAD = (
    "ord",
    "path",
    "kind",
    "verdict",
    "severity",
    "category",
    "confidence",
    "decision",
    "calculations",
    "citations",
    "suggestion",
    "edited_text",
    "note",
)


def _safe(v: str) -> str:
    """Spreadsheet formula injection guard: a cell never starts with = + - @."""
    return "'" + v if v[:1] in ("=", "+", "-", "@") else v


def findings_csv(r: ReviewDetailOut) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(CSV_HEAD)
    for f in r.findings:
        row = [
            str(f.ord),
            f.path,
            f.kind,
            f.verdict.value,
            f.severity or "",
            f.category or "",
            f.confidence or "",
            f.decision,
            " | ".join(c.expr for c in f.calculations),
            " | ".join(_citations(f)),
            f.suggestion or "",
            f.edited_text or "",
            f.note or "",
        ]
        w.writerow([_safe(x) for x in row])
    return ("\ufeff" + buf.getvalue()).encode("utf-8")
