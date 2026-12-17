"""Production readiness (#356): native PDF exports, DOCX preview, re-attaching an original file,
and legal metadata that is never guessed."""

from __future__ import annotations

import io
from typing import Any

import pdfplumber
import pytest
from docx import Document

from tests.integration.admin_auth import admin_headers
from tests.integration.test_library import _seed_labor
from tests.integration.test_reviews import login
from tests.integration.test_studio import CONTRACT, make

pytestmark = pytest.mark.integration


def pdf_text(data: bytes) -> str:
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        return "\n".join(p.extract_text() or "" for p in pdf.pages)


async def test_pdf_exports_are_real_files(client: Any) -> None:
    h = await login(client)
    nb, review = await make(client, h)
    base = f"/v1/notebooks/{nb}/reviews/{review['id']}"
    await client.post(f"{base}/comments", json={"body": "Обсудить с HR"}, headers=h)
    draft = await client.get(f"{base}/export?format=pdf", headers=h)
    assert draft.status_code == 200 and draft.headers["content-type"] == "application/pdf"
    assert draft.content.startswith(b"%PDF")
    text = pdf_text(draft.content)
    assert "09:00" in text and "Обсудить с HR" not in text  # a clean draft: no comments
    report = pdf_text((await client.get(f"{base}/export?format=report_pdf", headers=h)).content)
    assert "9.5 × 6 = 57" in report and "Обсудить с HR" in report and "Статья 68" in report
    summary = pdf_text(
        (await client.get(f"{base}/export?format=report_pdf&include=summary", headers=h)).content
    )
    assert "Сводка" in summary and "Предлагаемая редакция" not in summary
    original = await client.get(f"{base}/export?format=original_pdf", headers=h)
    assert original.status_code == 200 and "ТРУДОВОЙ ДОГОВОР" in pdf_text(original.content)
    src = review["source_id"]
    cmp = await client.get(
        f"/v1/notebooks/{nb}/compare",
        params={"left": f"source:{src}", "right": f"draft:{review['id']}", "format": "pdf"},
        headers=h,
    )
    assert cmp.status_code == 200 and "Сравнение" in pdf_text(cmp.content)


async def test_pdf_keeps_kazakh_letters_and_pages() -> None:
    from app.services.pdf_export import text_pdf

    kk = "Жұмыс уақыты аптасына 40 сағаттан аспауға тиіс: әғқңөұүһі ӘҒҚҢӨҰҮҺІ."
    data = text_pdf("Еңбек шарты", "\n".join([kk] * 120))
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        assert len(pdf.pages) >= 2
        first = pdf.pages[0].extract_text() or ""
        assert "әғқңөұүһі" in first and "1/" in (pdf.pages[0].extract_text() or "")


def _docx(build: Any) -> bytes:
    doc = Document()
    build(doc)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


async def test_docx_preview_keeps_structure(client: Any) -> None:
    h = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "Превью"}, headers=h)).json()["id"]

    def build(doc: Any) -> None:
        doc.add_heading("Договор аренды", level=1)
        p = doc.add_paragraph("Арендатор ")
        p.add_run("обязан").bold = True
        p.add_run(" платить вовремя.")
        doc.add_paragraph("Первый пункт списка", style="List Number")
        doc.add_paragraph("Маркер", style="List Bullet")
        t = doc.add_table(rows=2, cols=2)
        t.cell(0, 0).text, t.cell(0, 1).text = "Сумма", "100 000 тенге"
        t.cell(1, 0).text, t.cell(1, 1).text = "Срок", "12 месяцев"

    up = await client.post(
        f"/v1/notebooks/{nb}/sources/file",
        files={"file": ("arenda.docx", _docx(build), "application/octet-stream")},
        headers=h,
    )
    sid = up.json()["id"]
    r = await client.get(f"/v1/notebooks/{nb}/sources/{sid}/preview", headers=h)
    assert r.status_code == 200, r.text
    blocks = r.json()["blocks"]
    kinds = [b["kind"] for b in blocks]
    assert kinds[0] == "heading" and "table" in kinds and kinds.count("list") == 2
    para = next(b for b in blocks if b["kind"] == "paragraph")
    assert any(run["b"] and run["text"] == "обязан" for run in para["runs"])
    lists = [b for b in blocks if b["kind"] == "list"]
    assert lists[0]["ordered"] is True and lists[1]["ordered"] is False
    assert next(b for b in blocks if b["kind"] == "table")["rows"][1] == ["Срок", "12 месяцев"]
    assert "layout" in r.json()["limits"]
    # members only; a PDF has no DOCX preview
    assert (
        await client.get(f"/v1/notebooks/{nb}/sources/{sid}/preview", headers=await login(client))
    ).status_code == 404


async def test_reupload_original_only_with_the_same_text(client: Any) -> None:
    h = await login(client)
    nb, review = await make(client, h)  # the contract was pasted as text: no original file
    sid = review["source_id"]
    url = f"/v1/notebooks/{nb}/sources/{sid}/file"
    assert (await client.get(url, headers=h)).status_code == 404

    def other(doc: Any) -> None:
        doc.add_paragraph("Совсем другой договор купли-продажи автомобиля.")

    bad = await client.put(url, files={"file": ("x.docx", _docx(other), "a/b")}, headers=h)
    assert bad.status_code == 409 and bad.json()["detail"] == "file_mismatch"

    def same(doc: Any) -> None:
        for line in CONTRACT.strip("\n").split("\n"):
            doc.add_paragraph(line)

    data = _docx(same)
    ok = await client.put(url, files={"file": ("dogovor.docx", data, "a/b")}, headers=h)
    assert ok.status_code == 200, ok.text
    assert (await client.get(url, headers=h)).content == data
    again = await client.put(url, files={"file": ("dogovor.docx", data, "a/b")}, headers=h)
    assert again.status_code == 409 and again.json()["detail"] == "file_exists"
    # the analysis is untouched
    detail = (await client.get(f"/v1/notebooks/{nb}/reviews/{review['id']}", headers=h)).json()
    assert len(detail["findings"]) == len(review["findings"])


async def test_law_metadata_is_admin_entered_or_read_from_the_text(
    client: Any, monkeypatch: Any
) -> None:
    await _seed_labor(monkeypatch)
    law = (await client.get("/v1/library/labor-code/text")).json()
    meta = law["meta"]
    # nothing is guessed: no admin entry yet → unknown, and the sync date is a separate field
    assert meta["legal_status"] == "unknown" and meta["effective_on"] is None
    assert meta["synced_at"] is not None
    admin = await admin_headers(client)
    r = await client.put(
        "/v1/admin/library/labor-code/meta",
        json={
            "official_ref": "№ 414-V",
            "effective_on": "2016-01-01",
            "legal_status": "in_force",
            "meta_source_url": "https://adilet.zan.kz/rus/docs/K1500000414",
        },
        headers=admin,
    )
    assert r.status_code == 200, r.text
    assert r.json()["meta_checked_at"] is not None
    meta = (await client.get("/v1/library/labor-code/text")).json()["meta"]
    assert (meta["effective_on"], meta["legal_status"]) == ("2016-01-01", "in_force")
    bad = await client.put(
        "/v1/admin/library/labor-code/meta",
        json={"meta_source_url": "https://example.com/law"},
        headers=admin,
    )
    assert bad.status_code == 422
    user = await login(client)
    assert (
        await client.put("/v1/admin/library/labor-code/meta", json={}, headers=user)
    ).status_code == 403
