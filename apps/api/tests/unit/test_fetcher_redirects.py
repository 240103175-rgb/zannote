"""#332: a source fetched by link must not be led to a private address by a redirect, and a huge
response must be cut off while it downloads, not after."""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable

import httpx
import pytest

from app.integrations import fetcher
from app.integrations.fetcher import UnsafeUrlError, fetch_document

PUBLIC = "http://93.184.216.34"  # an IP literal: no DNS lookup in unit tests
PAGE = "<html><head><title>Закон</title></head><body><main>Статья 1. Текст.</main></body></html>"


def _client(handler: Callable[[httpx.Request], httpx.Response]) -> httpx.AsyncClient:
    # follow_redirects=True on purpose: the fetcher must not rely on the client's setting
    return httpx.AsyncClient(transport=httpx.MockTransport(handler), follow_redirects=True)


def _redirecting_to(target: str, seen: list[str]) -> Callable[[httpx.Request], httpx.Response]:
    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(str(req.url))
        if str(req.url) == f"{PUBLIC}/doc":
            return httpx.Response(302, headers={"Location": target})
        return httpx.Response(200, text=PAGE)

    return handler


@pytest.mark.parametrize(
    "target",
    [
        "http://169.254.169.254/latest/meta-data/",  # cloud metadata (link-local)
        "http://127.0.0.1:8000/internal",  # loopback
        "http://10.0.0.5/",  # private network
        "file:///etc/passwd",  # not http(s)
    ],
)
async def test_redirect_to_a_non_public_address_is_refused(target: str) -> None:
    seen: list[str] = []
    async with _client(_redirecting_to(target, seen)) as c:
        with pytest.raises(UnsafeUrlError):
            await fetch_document(f"{PUBLIC}/doc", client=c)
    assert seen == [f"{PUBLIC}/doc"], "the non-public address must never be requested"


async def test_redirect_between_public_pages_still_works() -> None:
    seen: list[str] = []
    async with _client(_redirecting_to("/moved?x=1", seen)) as c:
        got = await fetch_document(f"{PUBLIC}/doc", client=c)
    assert seen == [f"{PUBLIC}/doc", f"{PUBLIC}/moved?x=1"]
    assert got.final_url == f"{PUBLIC}/moved?x=1"
    assert "Статья 1" in got.text


async def test_endless_redirects_are_cut() -> None:
    hops = {"n": 0}

    def loop(req: httpx.Request) -> httpx.Response:
        hops["n"] += 1
        return httpx.Response(302, headers={"Location": f"/r{hops['n']}"})

    async with _client(loop) as c:
        with pytest.raises(ValueError, match="too_many_redirects"):
            await fetch_document(f"{PUBLIC}/doc", client=c)
    assert hops["n"] <= fetcher.MAX_REDIRECTS + 1


async def test_oversized_response_stops_while_downloading(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(fetcher, "MAX_BYTES", 10_000)
    sent = {"chunks": 0}

    async def endless() -> AsyncIterator[bytes]:
        for _ in range(1_000):
            sent["chunks"] += 1
            yield b"x" * 1_000

    async with _client(lambda _req: httpx.Response(200, content=endless())) as c:
        with pytest.raises(ValueError, match="document_too_large"):
            await fetch_document(f"{PUBLIC}/doc", client=c)
    assert sent["chunks"] < 50, "the body must not be read to the end"
