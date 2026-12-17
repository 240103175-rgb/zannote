"""Native PDF exports (#356): the corrected contract, the review report, the risk summary and the
comparison report, generated on the server — no browser print dialog.

DejaVu Sans covers Russian and every Kazakh letter (ә ғ қ ң ө ұ ү һ і). The font comes from the
system package `fonts-dejavu-core` (installed in the API image); `ZANNOTE_PDF_FONT_DIR` overrides
the folder. Text from the contract is written as plain text only — nothing in it is interpreted.
"""

from __future__ import annotations

import os
import re
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path

from fpdf import FPDF

from app.schemas import CompareOut, FindingOut, ReviewDetailOut
from app.services.review_export import (
    DECISION_RU,
    DISCLAIMER,
    SEVERITY_RU,
    STATUS_RU,
    VERDICT_RU,
    ReportExtras,
    _citations,
)

PDF_MIME = "application/pdf"
FONT_DIRS = (
    os.environ.get("ZANNOTE_PDF_FONT_DIR", ""),
    "/usr/share/fonts/truetype/dejavu",
    "/usr/share/fonts/dejavu",
)
INK = (25, 25, 25)
MUTED = (100, 100, 100)
GREEN = (11, 110, 79)
RED = (180, 35, 24)
# control characters other than tab/newline break the PDF text operators
_BAD = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")
SEV_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3}


class FontMissingError(RuntimeError):
    """The server has no TTF with Cyrillic glyphs; the export cannot be made honestly."""


def _font_dir() -> Path:
    for d in FONT_DIRS:
        if d and (Path(d) / "DejaVuSans.ttf").is_file():
            return Path(d)
    raise FontMissingError("DejaVuSans.ttf not found")


def _clean(text: str) -> str:
    return _BAD.sub(" ", text.replace("\r\n", "\n").replace("\r", "\n"))


class _Doc(FPDF):
    def __init__(self, title: str) -> None:
        super().__init__(format="A4")
        d = _font_dir()
        self.add_font("DejaVu", "", str(d / "DejaVuSans.ttf"))
        bold = d / "DejaVuSans-Bold.ttf"
        self.add_font("DejaVu", "B", str(bold if bold.is_file() else d / "DejaVuSans.ttf"))
        self.set_margins(18, 16, 18)
        self.set_auto_page_break(auto=True, margin=16)
        self.set_title(_clean(title)[:200])
        self.set_creator("ZanNote")
        self.footer_text = f"ZanNote · {datetime.now(UTC).strftime('%d.%m.%Y')}"
        self.add_page()

    def footer(self) -> None:
        self.set_y(-12)
        self.set_font("DejaVu", "", 8)
        self.set_text_color(*MUTED)
        self.cell(0, 6, f"{self.footer_text} · {self.page_no()}/{{nb}}", align="C")

    def text_block(
        self,
        text: str,
        size: float = 10.5,
        bold: bool = False,
        color: tuple[int, int, int] = INK,
        indent: float = 0,
        gap: float = 1.5,
    ) -> None:
        self.set_font("DejaVu", "B" if bold else "", size)
        self.set_text_color(*color)
        self.set_x(self.l_margin + indent)
        self.multi_cell(0, size * 0.5, _clean(text), new_x="LMARGIN", new_y="NEXT")
        self.ln(gap)

    def heading(self, text: str, level: int = 1) -> None:
        self.ln(2 if level > 1 else 0)
        self.text_block(text, size=15 if level == 1 else 12.5, bold=True, gap=2.5)

    def bullet(self, text: str, color: tuple[int, int, int] = INK) -> None:
        self.text_block(f"•  {text}", size=10, color=color, indent=4, gap=0.8)

    def quote(self, text: str) -> None:
        self.set_draw_color(*GREEN)
        y0 = self.get_y()
        self.text_block(text, size=10, color=(60, 60, 60), indent=5, gap=0)
        self.line(self.l_margin + 2, y0, self.l_margin + 2, self.get_y())
        self.ln(2)

    def rule(self) -> None:
        self.set_draw_color(210, 210, 210)
        self.line(self.l_margin, self.get_y(), self.w - self.r_margin, self.get_y())
        self.ln(3)

    def table(self, head: Sequence[str], rows: Sequence[Sequence[str]]) -> None:  # type: ignore[override]
        self.set_font("DejaVu", "", 9)
        self.set_text_color(*INK)
        with super().table(
            col_widths=tuple(1 for _ in head), text_align="LEFT", line_height=4.8, padding=1.2
        ) as t:
            r = t.row()
            for h in head:
                r.cell(_clean(h))
            for row in rows:
                r = t.row()
                for v in row:
                    r.cell(_clean(v)[:600])
        self.ln(3)

    def bytes(self) -> bytes:
        self.alias_nb_pages()
        return bytes(self.output())


def text_pdf(title: str, text: str) -> bytes:
    """A plain document: the corrected contract (no comments, no analysis) or extracted text."""
    doc = _Doc(title)
    doc.heading(title)
    for para in _clean(text).split("\n"):
        if para.strip():
            doc.text_block(para, size=11, gap=1.2)
        else:
            doc.ln(2.5)
    return doc.bytes()


def _finding(doc: _Doc, f: FindingOut, inc: frozenset[str]) -> None:
    meta = [SEVERITY_RU.get(f.severity or "", ""), DECISION_RU.get(f.decision, f.decision)]
    doc.text_block(f"{f.path or '—'} · {VERDICT_RU[f.verdict.value]}", size=11, bold=True, gap=0.5)
    doc.text_block(" · ".join(m for m in meta if m), size=9, color=MUTED, gap=1.5)
    if f.clause_text:
        doc.quote(f.clause_text[:1500])
    for s in f.explanation:
        doc.bullet(s.text)
    for c in f.calculations:
        doc.bullet(f"Расчёт: {c.expr}")
    if f.consequences:
        doc.text_block(f"Последствия: {f.consequences}", size=10)
    wording = f.edited_text if f.decision == "edited" else f.suggestion
    if wording and "suggestions" in inc:
        doc.text_block("Предлагаемая редакция:", size=10, bold=True, color=GREEN, gap=0.5)
        doc.text_block(wording, size=10, color=GREEN)
    refs = _citations(f) if "citations" in inc else []
    if refs:
        doc.text_block("Нормы: " + "; ".join(refs), size=9, color=GREEN)
    if f.note:
        doc.text_block(f"Заметка: {f.note}", size=9, color=MUTED)
    doc.rule()


def _summary(doc: _Doc, r: ReviewDetailOut) -> None:
    doc.heading("Сводка", 2)
    st = r.stats
    sev = st.by_severity
    doc.table(
        ("Показатель", "Значение"),
        (
            ("Пунктов в договоре", str(st.clauses)),
            ("Пунктов проверено", str(st.clauses_checked)),
            ("Пунктов с нарушением", str(st.clauses_conflict)),
            ("Пунктов соответствует", str(st.clauses_compliant)),
            ("Пунктов без нормы в блокноте", str(st.clauses_not_covered)),
            ("Недостающих условий", str(st.missing)),
            ("Замечаний, требующих решения", str(st.issues)),
            ("Из них критичных", str(st.critical)),
            ("Высокий риск", str(sev.get("high", 0))),
            ("Средний риск", str(sev.get("medium", 0))),
            ("Решено", f"{st.issues_decided} из {st.issues}"),
            ("Режим / позиция", f"{r.mode} / {r.perspective}"),
            ("Тип договора", r.contract_type or "—"),
        ),
    )


def report_pdf(r: ReviewDetailOut, extras: ReportExtras | None = None) -> bytes:
    """The review report with the parts the user chose (`include={"summary"}`: risk summary)."""
    ex = extras or ReportExtras()
    inc = ex.include
    title = f"Отчёт о проверке: {r.title or r.source_title}"
    doc = _Doc(title)
    doc.heading(title)
    doc.text_block(DISCLAIMER, size=9, color=MUTED, gap=3)
    if "summary" in inc:
        _summary(doc, r)
    if "findings" in inc or "suggestions" in inc:
        issues = [f for f in r.findings if f.verdict.value == "conflict"]
        issues.sort(key=lambda f: (SEV_ORDER.get(f.severity or "", 9), f.ord))
        doc.heading("Проблемы", 2)
        if not issues:
            doc.text_block("Противоречий с нормами блокнота не найдено.")
        for f in issues:
            _finding(doc, f, inc)
        rest = [f for f in r.findings if f.verdict.value != "conflict"]
        if rest and "findings" in inc:
            doc.heading("Остальные пункты", 2)
            for f in rest:
                _finding(doc, f, inc)
    if "comments" in inc and ex.comments:
        doc.heading("Комментарии", 2)
        doc.table(("Автор", "Где", "Текст"), [list(c) for c in ex.comments])
    if "history" in inc and ex.history:
        doc.heading("История действий", 2)
        doc.table(("Когда", "Кто", "Что"), [list(h) for h in ex.history])
    return doc.bytes()


def compare_pdf(c: CompareOut) -> bytes:
    title = f"Сравнение: {c.left_title} → {c.right_title}"
    doc = _Doc(title)
    doc.heading(title)
    s = c.summary
    doc.table(
        ("Изменено", "Добавлено", "Удалено", "Без изменений", "Существенных"),
        [[str(s.get(k, 0)) for k in ("changed", "added", "removed", "same", "significant")]],
    )
    doc.text_block(DISCLAIMER, size=9, color=MUTED, gap=3)
    for row in c.clauses:
        if row.status == "same":
            continue
        doc.text_block(
            f"{row.right_path or row.left_path or '—'} · {STATUS_RU[row.status]}"
            + (" · существенно" if row.significant else ""),
            size=11,
            bold=True,
        )
        if row.left:
            doc.text_block(f"Было: {row.left[:1500]}", size=10, color=RED)
        if row.right:
            doc.text_block(f"Стало: {row.right[:1500]}", size=10, color=GREEN)
        for ch in row.changes:
            doc.bullet(f"{ch.kind}: {ch.before or '—'} → {ch.after or '—'}")
        doc.rule()
    return doc.bytes()
