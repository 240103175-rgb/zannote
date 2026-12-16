"""Fetch legal texts from adilet.zan.kz (or a generic URL) with SSRF protection and resilience."""

from __future__ import annotations

import asyncio
import ipaddress
import ssl
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
from selectolax.lexbor import LexborHTMLParser as HTMLParser

from app.core.resilience import CircuitBreaker, RetryableError, RetryPolicy, resilient

ADILET_HOSTS = {"adilet.zan.kz", "www.adilet.zan.kz", "old.adilet.zan.kz"}
# adilet.zan.kz became a JavaScript app: its server page is a 1.5 KB shell without the law text.
# The previous site, still run by the same institute, serves the full text as HTML under the
# same /rus/docs/<id> paths, so we read from there and keep the canonical link for users (#230).
ADILET_TEXT_HOST = "old.adilet.zan.kz"
MAX_BYTES = 15 * 1024 * 1024
# A redirect is followed only after its target passes the same public-address check (#332).
MAX_REDIRECTS = 5
_REDIRECT_CODES = frozenset({301, 302, 303, 307, 308})
_CANDIDATE_SELECTORS = ("div.container_gamma", "div#text", "div.text", "article", "main")
_breaker = CircuitBreaker("adilet", failure_threshold=3, reset_after_s=60)


# adilet.zan.kz serves its leaf certificate without the intermediate (browsers fetch it via AIA;
# httpx does not), so every fetch failed with "unable to get local issuer certificate". We ship
# that public intermediate (GoGetSSL G2 ... CA-1, issued by DigiCert Global Root G2, valid to
# 2032-06-22, sha256 8A:AD:F0:68:...:3F:3E:72) and trust it on top of the normal CA bundle.
_EXTRA_CA = Path(__file__).parent / "certs" / "gogetssl-g2-tls-rsa4096-2022-ca1.pem"


@cache
def tls_context() -> ssl.SSLContext:
    import certifi

    ctx = ssl.create_default_context(cafile=certifi.where())
    ctx.load_verify_locations(cafile=str(_EXTRA_CA))
    return ctx


class UnsafeUrlError(ValueError):
    pass


@dataclass(frozen=True)
class Fetched:
    title: str
    text: str
    final_url: str


async def assert_public_url(url: str) -> None:
    """Reject non-http(s) schemes and hosts resolving to private/loopback/link-local ranges."""
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise UnsafeUrlError("unsupported_url")
    infos = await asyncio.get_running_loop().getaddrinfo(parsed.hostname, None)
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            raise UnsafeUrlError("private_address")


def is_adilet(url: str) -> bool:
    return (urlparse(url).hostname or "") in ADILET_HOSTS


def text_url(url: str) -> str:
    """Where to read a document's text: adilet links go to the server-rendered old host."""
    if not is_adilet(url):
        return url
    return urlparse(url)._replace(netloc=ADILET_TEXT_HOST, scheme="https").geturl()


def html_to_text(html: str) -> tuple[str, str]:
    tree = HTMLParser(html)
    for tag in ("script", "style", "nav", "header", "footer", "noscript"):
        for node in tree.css(tag):
            node.decompose()
    title_node = tree.css_first("h1") or tree.css_first("title")
    title = title_node.text(strip=True) if title_node else "Документ"
    best: Any = None
    for sel in _CANDIDATE_SELECTORS:
        candidate = tree.css_first(sel)
        if candidate is not None and len(candidate.text()) > 500:
            best = candidate
            break
    root = best or tree.body or tree.root
    text = root.text(separator="\n") if root else ""
    lines = [ln.strip() for ln in text.splitlines()]
    return title[:500], "\n".join(ln for ln in lines if ln)


async def _read_capped(resp: httpx.Response) -> bytes:
    """Read the body, stopping as soon as it exceeds MAX_BYTES (never the whole body first)."""
    declared = resp.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_BYTES:
        raise ValueError("document_too_large")
    body = bytearray()
    async for part in resp.aiter_bytes():
        body.extend(part)
        if len(body) > MAX_BYTES:
            raise ValueError("document_too_large")
    return bytes(body)


async def _get_public(c: httpx.AsyncClient, url: str) -> tuple[bytes, str, str]:
    """GET `url`, following redirects by hand: every hop must pass `assert_public_url` (#332).

    Returns the body, its text encoding and the final URL.
    """
    current = url
    for _ in range(MAX_REDIRECTS + 1):
        await assert_public_url(current)
        async with c.stream("GET", current, follow_redirects=False) as r:
            location = r.headers.get("location")
            if r.status_code in _REDIRECT_CODES and location:
                current = str(r.url.join(location))
                continue
            if r.status_code == 429 or r.status_code >= 500:
                raise RetryableError(f"fetch {r.status_code}")
            r.raise_for_status()
            return await _read_capped(r), r.encoding or "utf-8", current
    raise ValueError("too_many_redirects")


async def fetch_document(url: str, client: httpx.AsyncClient | None = None) -> Fetched:
    url = text_url(url)
    await assert_public_url(url)
    own = client is None
    c = client or httpx.AsyncClient(headers={"User-Agent": "ZanNoteBot/0.1"}, verify=tls_context())

    async def _get() -> tuple[bytes, str, str]:
        return await _get_public(c, url)

    try:
        body, encoding, final_url = await resilient(
            "adilet" if is_adilet(url) else "url_fetch",
            _get,
            policy=RetryPolicy(attempts=3, timeout_s=15),
            breaker=_breaker if is_adilet(url) else None,
        )
    finally:
        if own:
            await c.aclose()
    title, text = html_to_text(body.decode(encoding, errors="replace"))
    return Fetched(title=title, text=text, final_url=final_url)
