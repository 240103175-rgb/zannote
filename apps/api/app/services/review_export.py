"""Export center (#346): the corrected contract (DOCX), the review report (DOCX) and a CSV.

Everything is built from what the review stored: no new model call, no number that is not in
a finding. The report says plainly that it is an AI-assisted analysis, not legal advice.
"""

from __future__ import annotations

import csv
import io
import re
import zipfile
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from xml.sax.saxutils import escape

from docx import Document
from docx.enum.text import WD_COLOR_INDEX
from docx.shared import Pt, RGBColor

from app.schemas import CompareOut, FindingOut, ReviewDetailOut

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


REPORT_PARTS = ("summary", "findings", "suggestions", "citations", "comments", "history")


@dataclass
class ReportExtras:
    """What the user chose to include (#352) and the review's comments and history."""

    include: frozenset[str] = frozenset(REPORT_PARTS)
    comments: Sequence[tuple[str, str, str]] = ()  # (author, where, body)
    history: Sequence[tuple[str, str, str]] = ()  # (when, who, what)


def _finding(doc: object, f: FindingOut, inc: frozenset[str] = frozenset(REPORT_PARTS)) -> None:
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
    if wording and "suggestions" in inc:
        p = doc.add_paragraph()  # type: ignore[attr-defined]
        p.add_run("Предлагаемая редакция: ").bold = True
        r = p.add_run(wording)
        r.font.highlight_color = WD_COLOR_INDEX.BRIGHT_GREEN
    refs = _citations(f) if "citations" in inc else []
    if refs:
        p = doc.add_paragraph("Нормы: " + "; ".join(refs))  # type: ignore[attr-defined]
        p.runs[0].font.color.rgb = RGBColor(0x0B, 0x6E, 0x4F)
    if f.note:
        doc.add_paragraph(f"Заметка: {f.note}")  # type: ignore[attr-defined]


def report_docx(r: ReviewDetailOut, extras: ReportExtras | None = None) -> bytes:
    ex = extras or ReportExtras()
    inc = ex.include
    doc = Document()
    doc.styles["Normal"].font.size = Pt(10.5)
    doc.add_heading(f"Отчёт о проверке: {r.title or r.source_title}", level=1)
    doc.add_paragraph(DISCLAIMER).runs[0].italic = True
    if "summary" in inc:
        _summary_block(doc, r)
    if "findings" in inc or "suggestions" in inc:
        _findings_block(doc, r, inc)
    if "comments" in inc and ex.comments:
        doc.add_heading("Комментарии", level=2)
        for who, where, body in ex.comments:
            doc.add_paragraph(f"{who} · {where}: {body}", style="List Bullet")
    if "history" in inc and ex.history:
        doc.add_heading("История действий", level=2)
        for when, who, what in ex.history:
            doc.add_paragraph(f"{when} · {who} · {what}", style="List Bullet")
    return _bytes(doc)


def _summary_block(doc: object, r: ReviewDetailOut) -> None:
    st = r.stats
    doc.add_paragraph(  # type: ignore[attr-defined]
        f"Пунктов в договоре: {st.clauses}, проверено: {st.clauses_checked}. "
        f"Пунктов с нарушением: {st.clauses_conflict}. Соответствуют: {st.clauses_compliant}. "
        f"Нет нормы: {st.clauses_not_covered}. Недостающих условий: {st.missing}. "
        f"Замечаний, требующих решения: {st.issues}, решено: {st.issues_decided}."
    )
    doc.add_paragraph(  # type: ignore[attr-defined]
        f"Режим: {r.mode}. Позиция: {r.perspective}. Тип договора: {r.contract_type or '—'}."
    )


def _findings_block(doc: object, r: ReviewDetailOut, inc: frozenset[str]) -> None:
    order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    issues = [f for f in r.findings if f.verdict.value == "conflict"]
    issues.sort(key=lambda f: (order.get(f.severity or "", 9), f.ord))
    doc.add_heading("Проблемы", level=2)  # type: ignore[attr-defined]
    if not issues:
        doc.add_paragraph("Противоречий с нормами блокнота не найдено.")  # type: ignore[attr-defined]
    for f in issues:
        _finding(doc, f, inc)
    rest = [f for f in r.findings if f.verdict.value != "conflict"]
    if rest and "findings" in inc:
        doc.add_heading("Остальные пункты", level=2)  # type: ignore[attr-defined]
        for f in rest:
            _finding(doc, f, inc)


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


def _rows(r: ReviewDetailOut) -> Iterable[list[str]]:
    for f in r.findings:
        yield [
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


def findings_csv(r: ReviewDetailOut) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(CSV_HEAD)
    for row in _rows(r):
        w.writerow([_safe(x) for x in row])
    return ("\ufeff" + buf.getvalue()).encode("utf-8")


XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
_XLSX_STATIC = {
    "[Content_Types].xml": (
        '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/'
        'package/2006/content-types"><Default Extension="rels" ContentType="application/'
        'vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType='
        '"application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/'
        'vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName='
        '"/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-'
        'officedocument.spreadsheetml.worksheet+xml"/></Types>'
    ),
    "_rels/.rels": (
        '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.'
        'openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://'
        'schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target='
        '"xl/workbook.xml"/></Relationships>'
    ),
    "xl/workbook.xml": (
        '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.'
        'org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/'
        'officeDocument/2006/relationships"><sheets><sheet name="Findings" sheetId="1" '
        'r:id="rId1"/></sheets></workbook>'
    ),
    "xl/_rels/workbook.xml.rels": (
        '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.'
        'openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://'
        'schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target='
        '"worksheets/sheet1.xml"/></Relationships>'
    ),
}
_XML_BAD = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")


def _cell(v: str) -> str:
    # inline strings only: a cell is never a formula, whatever the text starts with
    text = escape(_XML_BAD.sub("", v))
    return f'<c t="inlineStr"><is><t xml:space="preserve">{text}</t></is></c>'


def findings_xlsx(r: ReviewDetailOut) -> bytes:
    """A minimal valid .xlsx written by hand: no extra dependency for one sheet of text."""
    rows = [list(CSV_HEAD), *_rows(r)]
    body = "".join("<row>" + "".join(_cell(v) for v in row) + "</row>" for row in rows)
    sheet = (
        '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.'
        f'org/spreadsheetml/2006/main"><sheetData>{body}</sheetData></worksheet>'
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, xml in _XLSX_STATIC.items():
            z.writestr(name, xml)
        z.writestr("xl/worksheets/sheet1.xml", sheet)
    return buf.getvalue()


STATUS_RU = {
    "same": "без изменений",
    "changed": "изменён",
    "added": "добавлен",
    "removed": "удалён",
}


def compare_docx(c: CompareOut) -> bytes:
    doc = Document()
    doc.styles["Normal"].font.size = Pt(10.5)
    doc.add_heading(f"Сравнение: {c.left_title} → {c.right_title}", level=1)
    s = c.summary
    doc.add_paragraph(
        f"Изменено: {s.get('changed', 0)}. Добавлено: {s.get('added', 0)}. "
        f"Удалено: {s.get('removed', 0)}. Без изменений: {s.get('same', 0)}. "
        f"Существенных: {s.get('significant', 0)}."
    )
    doc.add_paragraph(DISCLAIMER).runs[0].italic = True
    for row in c.clauses:
        if row.status == "same":
            continue
        head = doc.add_paragraph()
        head.add_run(
            f"{row.right_path or row.left_path or '—'} · {STATUS_RU[row.status]}"
        ).bold = True
        if row.left:
            p = doc.add_paragraph()
            run = p.add_run(row.left[:1500])
            run.font.strike = True
            run.font.color.rgb = RGBColor(0xB4, 0x23, 0x18)
        if row.right:
            p = doc.add_paragraph()
            p.add_run(row.right[:1500]).font.highlight_color = WD_COLOR_INDEX.BRIGHT_GREEN
        for ch in row.changes:
            doc.add_paragraph(
                f"{ch.kind}: {ch.before or '—'} → {ch.after or '—'}", style="List Bullet"
            )
    return _bytes(doc)
