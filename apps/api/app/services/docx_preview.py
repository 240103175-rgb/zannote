"""A structured, safe preview of an uploaded DOCX (#356).

The browser cannot render Word files, and turning a document into HTML would put untrusted markup
on the page. Instead the document is read into plain blocks — headings, paragraphs (with bold /
italic / underline runs), list items with their level and kind, and tables — which the web app
draws itself. Page layout, fonts, images, headers/footers, footnotes and text boxes are not kept;
the response says so in `limits`.
"""

from __future__ import annotations

import io
import re
import zipfile
from dataclasses import dataclass, field
from typing import Any, Literal

from docx import Document
from docx.oxml.ns import qn

MAX_BLOCKS = 4000
MAX_UNZIPPED = 60 * 1024 * 1024  # a zip bomb guard: a 20 MB upload may not unpack past this
HEADING = re.compile(r"^(?:heading|заголовок|title|название)\s*(\d)?", re.I)
LIMITS = ("layout", "images", "headers_footers", "footnotes", "text_boxes", "fonts")

BlockKind = Literal["heading", "paragraph", "list", "table"]


class PreviewTooLargeError(ValueError):
    pass


@dataclass
class Block:
    kind: BlockKind
    level: int = 0
    runs: list[dict[str, Any]] = field(default_factory=list)
    ordered: bool = False
    rows: list[list[str]] = field(default_factory=list)


def _check_zip(data: bytes) -> None:
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        if sum(i.file_size for i in z.infolist()) > MAX_UNZIPPED:
            raise PreviewTooLargeError("docx unpacks too large")


def _runs(p: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for r in p.runs:
        if not r.text:
            continue
        run = {"text": r.text, "b": bool(r.bold), "i": bool(r.italic), "u": bool(r.underline)}
        last = out[-1] if out else None
        if last and all(last[k] == run[k] for k in ("b", "i", "u")):
            last["text"] += r.text
        else:
            out.append(run)
    if not out and p.text:
        out.append({"text": p.text, "b": False, "i": False, "u": False})
    return out


def _num_formats(doc: Any) -> dict[tuple[str, int], str]:
    """(numId, level) → numFmt ('decimal', 'bullet', …) from the numbering part, if any."""
    try:
        numbering = doc.part.numbering_part.element
    except (KeyError, NotImplementedError, AttributeError):
        return {}
    abstract: dict[str, dict[int, str]] = {}
    for a in numbering.findall(qn("w:abstractNum")):
        levels: dict[int, str] = {}
        for lvl in a.findall(qn("w:lvl")):
            fmt = lvl.find(qn("w:numFmt"))
            levels[int(lvl.get(qn("w:ilvl"), "0"))] = (
                fmt.get(qn("w:val")) if fmt is not None else "decimal"
            )
        abstract[a.get(qn("w:abstractNumId"), "")] = levels
    out: dict[tuple[str, int], str] = {}
    for n in numbering.findall(qn("w:num")):
        ref = n.find(qn("w:abstractNumId"))
        if ref is None:
            continue
        for lvl, fmt in abstract.get(ref.get(qn("w:val"), ""), {}).items():
            out[(n.get(qn("w:numId"), ""), lvl)] = fmt
    return out


def _paragraph(p: Any, formats: dict[tuple[str, int], str]) -> Block | None:
    runs = _runs(p)
    if not runs:
        return None
    style = (p.style.name if p.style is not None else "") or ""
    m = HEADING.match(style)
    if m:
        return Block("heading", level=int(m.group(1) or 1), runs=runs)
    num = p._p.pPr.numPr if p._p.pPr is not None else None
    if num is not None and num.numId is not None:
        lvl = int(num.ilvl.val) if num.ilvl is not None else 0
        fmt = formats.get((str(num.numId.val), lvl), "decimal")
        return Block("list", level=lvl, runs=runs, ordered=fmt != "bullet")
    if "list" in style.lower():
        return Block("list", runs=runs, ordered="number" in style.lower())
    return Block("paragraph", runs=runs)


def preview(data: bytes) -> tuple[list[Block], bool]:
    """The document's blocks in order, and whether the list was cut at MAX_BLOCKS."""
    _check_zip(data)
    doc = Document(io.BytesIO(data))
    formats = _num_formats(doc)
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    blocks: list[Block] = []
    for child in doc.element.body.iterchildren():
        if len(blocks) >= MAX_BLOCKS:
            return blocks, True
        if child.tag == qn("w:p"):
            b = _paragraph(Paragraph(child, doc), formats)
            if b:
                blocks.append(b)
        elif child.tag == qn("w:tbl"):
            t = Table(child, doc)
            rows = [[c.text for c in row.cells] for row in t.rows]
            blocks.append(Block("table", rows=rows))
    return blocks, False
