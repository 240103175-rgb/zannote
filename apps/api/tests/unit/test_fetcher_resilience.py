import asyncio

import httpx
import pytest
import respx

from app.core.resilience import CircuitBreaker, CircuitOpenError, RetryPolicy, resilient
from app.core.security import sign_standard_webhook, verify_standard_webhook
from app.integrations.fetcher import UnsafeUrlError, assert_public_url, html_to_text


async def _nosleep(_: float) -> None:
    return None


async def test_retries_then_succeeds() -> None:
    calls = {"n": 0}

    async def flaky() -> str:
        calls["n"] += 1
        if calls["n"] < 3:
            raise httpx.ConnectError("boom")
        return "ok"

    assert await resilient("t", flaky, policy=RetryPolicy(attempts=3), sleep=_nosleep) == "ok"
    assert calls["n"] == 3


async def test_non_retryable_raises_immediately() -> None:
    calls = {"n": 0}

    async def bad() -> str:
        calls["n"] += 1
        raise ValueError("4xx-like")

    with pytest.raises(ValueError):
        await resilient("t", bad, policy=RetryPolicy(attempts=3), sleep=_nosleep)
    assert calls["n"] == 1


async def test_timeout_is_enforced() -> None:
    async def slow() -> str:
        await asyncio.sleep(1)
        return "late"

    with pytest.raises(TimeoutError):
        await resilient("t", slow, policy=RetryPolicy(attempts=1, timeout_s=0.01))


async def test_circuit_opens_and_half_opens() -> None:
    now = {"t": 0.0}
    breaker = CircuitBreaker("t", failure_threshold=2, reset_after_s=10, _clock=lambda: now["t"])

    async def fail() -> str:
        raise httpx.ConnectError("down")

    for _ in range(2):
        with pytest.raises(httpx.ConnectError):
            await resilient("t", fail, policy=RetryPolicy(attempts=1), breaker=breaker)
    with pytest.raises(CircuitOpenError):
        await resilient("t", fail, policy=RetryPolicy(attempts=1), breaker=breaker)
    now["t"] = 11

    async def ok() -> str:
        return "ok"

    assert await resilient("t", ok, policy=RetryPolicy(attempts=1), breaker=breaker) == "ok"
    assert not breaker.is_open


def test_backoff_has_full_jitter_and_cap() -> None:
    p = RetryPolicy(base_delay_s=1, max_delay_s=4)
    assert all(0 <= p.backoff(10) <= 4 for _ in range(100))


async def test_ssrf_guard_blocks_private_hosts() -> None:
    for url in (
        "http://127.0.0.1/x",
        "http://localhost/x",
        "file:///etc/passwd",
        "http://10.0.0.1",
    ):
        with pytest.raises(UnsafeUrlError):
            await assert_public_url(url)


def test_html_to_text_prefers_main_container() -> None:
    body = "Статья 1. " + "текст " * 120
    html = f"<html><title>ТК</title><nav>меню</nav><div id='text'>{body}</div><script>x</script></html>"
    title, text = html_to_text(html)
    assert title == "ТК" and "меню" not in text and text.startswith("Статья 1.")


def test_standard_webhook_signature_roundtrip_and_replay_window() -> None:
    sig = sign_standard_webhook("whsec_c2VjcmV0", "id1", "1000", b"{}")
    assert verify_standard_webhook("whsec_c2VjcmV0", "id1", "1000", b"{}", sig, now=1000)
    assert not verify_standard_webhook("whsec_c2VjcmV0", "id1", "1000", b"{}", sig, now=5000)
    assert not verify_standard_webhook("whsec_c2VjcmV0", "id1", "1000", b"{x}", sig, now=1000)


def test_tls_context_trusts_the_adilet_intermediate() -> None:
    """#224: adilet omits its intermediate; we ship it so verification succeeds in the cluster."""
    from app.integrations.fetcher import tls_context

    subjects = [
        dict(x[0] for x in c["subject"]).get("commonName") for c in tls_context().get_ca_certs()
    ]
    assert "GoGetSSL G2 TLS RSA4096 SHA256 2022 CA-1" in subjects
    assert tls_context().verify_mode.name == "CERT_REQUIRED"


def test_adilet_links_are_read_from_the_server_rendered_host() -> None:
    """#230: the new adilet is a JS app; the old host serves the text under the same path."""
    from app.integrations.fetcher import is_adilet, text_url

    assert text_url("https://adilet.zan.kz/rus/docs/K1500000414") == (
        "https://old.adilet.zan.kz/rus/docs/K1500000414"
    )
    assert text_url("http://www.adilet.zan.kz/kaz/docs/Z100000274_?x=1") == (
        "https://old.adilet.zan.kz/kaz/docs/Z100000274_?x=1"
    )
    assert text_url("https://example.com/a") == "https://example.com/a"
    assert is_adilet("https://old.adilet.zan.kz/rus/docs/K1500000414")


@respx.mock
async def test_fetch_document_reads_adilet_text_from_old_host(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.integrations import fetcher

    async def _public(url: str) -> None:
        return None

    monkeypatch.setattr(fetcher, "assert_public_url", _public)

    html = "<html><h1>ТК РК</h1><div class='container_gamma'>" + "Статья 1. Текст. " * 60 + "</div>"
    route = respx.get("https://old.adilet.zan.kz/rus/docs/K1500000414").mock(
        return_value=httpx.Response(200, text=html)
    )
    got = await fetcher.fetch_document("https://adilet.zan.kz/rus/docs/K1500000414")
    assert route.called and "Статья 1" in got.text
