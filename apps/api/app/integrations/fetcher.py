"""Fetch legal texts from adilet.zan.kz (or a generic URL) with SSRF protection and resilience."""

from __future__ import annotations

import asyncio
import ipaddress
import ssl
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import certifi
import httpx
from selectolax.lexbor import LexborHTMLParser as HTMLParser

from app.core.resilience import CircuitBreaker, RetryableError, RetryPolicy, resilient

ADILET_HOSTS = {"adilet.zan.kz", "www.adilet.zan.kz"}
MAX_BYTES = 15 * 1024 * 1024
_CANDIDATE_SELECTORS = ("div.container_gamma", "div#text", "div.text", "article", "main")
_breaker = CircuitBreaker("adilet", failure_threshold=3, reset_after_s=60)
# adilet.zan.kz omits its intermediate certificate; see certs/README.md (issue #81)


@lru_cache(maxsize=1)
def tls_context() -> ssl.SSLContext:
    """certifi roots + intermediates that some .kz sites forget to send. Verification stays on."""
    ctx = ssl.create_default_context(cafile=certifi.where())
    for crt in sorted(Path(__file__).with_name("certs").glob("*.crt")):
        ctx.load_verify_locations(cafile=str(crt))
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


MIN_TEXT_CHARS = 200


def ensure_document_text(url: str, text: str) -> None:
    """Refuse pages that are only an app shell (adilet.zan.kz renders acts with JavaScript)."""
    if len(text.strip()) >= MIN_TEXT_CHARS:
        return
    raise ValueError("adilet_page_without_text" if is_adilet(url) else "page_without_text")


async def fetch_document(url: str, client: httpx.AsyncClient | None = None) -> Fetched:
    await assert_public_url(url)
    own = client is None
    c = client or httpx.AsyncClient(
        follow_redirects=True, headers={"User-Agent": "ZanNoteBot/0.1"}, verify=tls_context()
    )

    async def _get() -> httpx.Response:
        r = await c.get(url)
        if r.status_code == 429 or r.status_code >= 500:
            raise RetryableError(f"fetch {r.status_code}")
        r.raise_for_status()
        if len(r.content) > MAX_BYTES:
            raise ValueError("document_too_large")
        return r

    try:
        resp = await resilient(
            "adilet" if is_adilet(url) else "url_fetch",
            _get,
            policy=RetryPolicy(attempts=3, timeout_s=15),
            breaker=_breaker if is_adilet(url) else None,
        )
    finally:
        if own:
            await c.aclose()
    title, text = html_to_text(resp.text)
    ensure_document_text(url, text)
    return Fetched(title=title, text=text, final_url=str(resp.url))
