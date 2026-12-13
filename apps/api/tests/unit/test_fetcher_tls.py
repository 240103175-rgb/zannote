"""adilet.zan.kz serves its leaf certificate without the intermediate (regression for #81)."""

from __future__ import annotations

import ssl

from app.integrations import fetcher

INTERMEDIATE_CN = "GoGetSSL G2 TLS RSA4096 SHA256 2022 CA-1"


def _subjects(ctx: ssl.SSLContext) -> set[str]:
    out = set()
    for cert in ctx.get_ca_certs():
        for rdn in cert["subject"]:
            for key, value in rdn:
                if key == "commonName":
                    out.add(value)
    return out


def test_fetch_context_trusts_adilet_intermediate() -> None:
    ctx = fetcher.tls_context()
    assert INTERMEDIATE_CN in _subjects(ctx)


def test_fetch_context_keeps_public_roots_and_verification() -> None:
    ctx = fetcher.tls_context()
    assert ctx.verify_mode == ssl.CERT_REQUIRED and ctx.check_hostname
    assert "DigiCert Global Root G2" in _subjects(ctx)  # still the normal certifi bundle


SPA_SHELL = """<!doctype html><html><head><title>НЦПС «Әділет»</title></head><body>
<noscript><h1>Әділет</h1><p>Для работы с поиском и текстами актов включите JavaScript.</p></noscript>
<div id="app"></div></body></html>"""


def test_adilet_page_without_law_text_gets_a_clear_error() -> None:
    _, text = fetcher.html_to_text(SPA_SHELL)
    try:
        fetcher.ensure_document_text("https://adilet.zan.kz/rus/docs/K1500000414", text)
    except ValueError as e:
        assert str(e) == "adilet_page_without_text"
    else:
        raise AssertionError("an empty adilet page must not be ingested")


def test_real_text_passes() -> None:
    law = "Статья 35. Испытательный срок\n" + "1. Испытательный срок не более трёх месяцев. " * 10
    fetcher.ensure_document_text("https://adilet.zan.kz/rus/docs/K1500000414", law)
