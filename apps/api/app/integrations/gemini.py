"""Gemini client (embeddings + structured generation) with a deterministic offline fake.

`ZN_LLM_MODE=fake` is used in CI, E2E and load tests so we never depend on, or pay for,
the live API there (requirement 2.5 / 2.6 cost safety).
"""

from __future__ import annotations

import hashlib
import json
import math
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any, Protocol

import httpx
import structlog

from app.core.config import Settings
from app.core.resilience import (
    CircuitBreaker,
    CircuitOpenError,
    RetryableError,
    RetryPolicy,
    resilient,
)

log = structlog.get_logger()

# How long one Gemini call may take. Worst case together: embedding, main model twice, fallback =
# under the ingress's 60 s for a question, and a 60-clause review fits the worker's 600 s job.
EMBED_POLICY = RetryPolicy(attempts=3, timeout_s=5)
MAIN_POLICY = RetryPolicy(attempts=2, timeout_s=12)
FALLBACK_POLICY = RetryPolicy(attempts=1, timeout_s=15)

BASE = "https://generativelanguage.googleapis.com/v1beta"
REASON_RE = re.compile(r"^[A-Z][A-Z0-9_]{2,63}$")


class LLMRejectedError(httpx.HTTPStatusError):
    """Gemini refused the request (4xx): bad/blocked key, API disabled, region, quota config.

    `reason` is Google's machine code (e.g. API_KEY_INVALID, SERVICE_DISABLED) — never
    the prompt or document text — so it is safe to store on a source and to log.
    """

    def __init__(self, response: httpx.Response) -> None:
        super().__init__(
            f"gemini {response.status_code}", request=response.request, response=response
        )
        self.reason = _google_reason(response)
        self.detail = _google_message(response)

    @property
    def code(self) -> str:
        base = f"llm_http_{self.response.status_code}"
        return f"{base}:{self.reason}" if self.reason else base


def _google_message(response: httpx.Response) -> str:
    """Google's own `error.message` (service text, never our prompt), truncated for logs."""
    try:
        msg = response.json().get("error", {}).get("message", "")
    except (ValueError, AttributeError):
        return ""
    return msg[:200] if isinstance(msg, str) else ""


def _google_reason(response: httpx.Response) -> str:
    """Pull `error.details[].reason` (or `error.status`) from a Google API error body."""
    try:
        err = response.json().get("error", {})
    except ValueError:
        return ""
    if not isinstance(err, dict):
        return ""
    candidates = [d.get("reason") for d in err.get("details") or [] if isinstance(d, dict)]
    candidates.append(err.get("status"))
    for c in candidates:
        if isinstance(c, str) and REASON_RE.match(c):
            return c
    return ""


TOKEN_RE = re.compile(r"\w+", re.UNICODE)

ANSWER_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "sentences": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "text": {"type": "STRING"},
                    "sources": {"type": "ARRAY", "items": {"type": "INTEGER"}},
                },
                "required": ["text", "sources"],
            },
        }
    },
    "required": ["sentences"],
}


REVIEW_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "verdict": {"type": "STRING", "enum": ["conflict", "compliant", "not_covered"]},
        "explanation": ANSWER_SCHEMA["properties"]["sentences"],
        "quote": {"type": "STRING"},
        "suggestion": {"type": "STRING"},
        # #346: optional legal reasoning; the service validates every value
        "severity": {"type": "STRING", "enum": ["critical", "high", "medium", "low", "none"]},
        "category": {"type": "STRING"},
        "confidence": {"type": "STRING", "enum": ["high", "medium", "low"]},
        "consequences": {"type": "STRING"},
        "needs_info": {"type": "STRING"},
        # #352: other acceptable wordings, e.g. one more balanced for the chosen side
        "alternatives": {"type": "ARRAY", "items": {"type": "STRING"}},
    },
    "required": ["verdict", "explanation", "quote", "suggestion"],
}


EXTRA_KEYS = ("severity", "category", "confidence", "consequences", "needs_info")
ALT_SEP = "\n\u241e\n"  # record separator: alternatives travel in Judgement.extra as one string


def _alternatives(raw: object) -> dict[str, str]:
    if not isinstance(raw, list):
        return {}
    alts = [str(a).strip()[:1500] for a in raw if str(a).strip()][:3]
    return {"alternatives": ALT_SEP.join(alts)} if alts else {}


@dataclass(frozen=True)
class Judgement:
    verdict: str
    explanation: list[dict[str, Any]]
    quote: str
    prompt_tokens: int
    completion_tokens: int
    model: str
    suggestion: str = ""  # a compliant rewrite of the clause; only meaningful for "conflict"
    # severity / category / confidence / consequences / needs_info as the model gave them (#346)
    extra: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class Generation:
    sentences: list[dict[str, Any]]
    prompt_tokens: int
    completion_tokens: int
    model: str


class LLM(Protocol):
    async def embed(self, texts: list[str]) -> list[list[float]]: ...
    async def answer(self, system: str, prompt: str, n_sources: int) -> Generation: ...
    async def review_clause(
        self, system: str, prompt: str, clause: str, sources: list[tuple[str, str]]
    ) -> Judgement: ...


def _tokens(text: str) -> list[str]:
    return [t.lower() for t in TOKEN_RE.findall(text) if len(t) > 2]


def _stem(tok: str) -> str:
    return tok[:6]  # crude ru/kk stemming: good enough for a deterministic fake


class FakeLLM:
    """Hashing-trick embeddings + extractive answers. Deterministic and free."""

    def __init__(self, dim: int) -> None:
        self.dim = dim

    async def embed(self, texts: list[str]) -> list[list[float]]:
        out = []
        for text in texts:
            vec = [0.0] * self.dim
            for tok in _tokens(text):
                h = int.from_bytes(hashlib.blake2b(_stem(tok).encode(), digest_size=8).digest())
                vec[h % self.dim] += 1.0 if (h >> 32) & 1 else -1.0
            norm = math.sqrt(sum(v * v for v in vec)) or 1.0
            out.append([v / norm for v in vec])
        return out

    async def answer(self, system: str, prompt: str, n_sources: int) -> Generation:
        """Extractive: for the top-2 sources, return the first body sentence (skip headings)."""
        blocks = re.findall(r"\[(\d+)\][^\n]*\n(.+?)(?=\n\n\[\d+\]|\n\nВопрос:)", prompt, re.S)
        sentences = []
        for num, body in blocks[: min(2, n_sources)]:
            lines = [ln for ln in body.strip().splitlines() if ln.strip()]
            if len(lines) > 1 and re.match(r"^\s*(Статья\s+\d|\d+-бап|Глава|\d+-тарау)", lines[0]):
                lines = lines[1:]
            text = " ".join(lines)
            first = re.split(r"(?<=[^\d\s][.!?])\s", text, maxsplit=1)[0][:400]
            sentences.append({"text": first, "sources": [int(num)]})
        return Generation(sentences, len(prompt) // 4, 60, "fake-extractive")

    async def review_clause(
        self, system: str, prompt: str, clause: str, sources: list[tuple[str, str]]
    ) -> Judgement:
        """Deterministic numeric-limit checker (hours, days, months) — see fake_judge."""
        from app.integrations.fake_judge import judge_with_rewrite

        verdict, explanation, quote, rewrite = judge_with_rewrite(clause, sources)
        return Judgement(verdict, explanation, quote, len(prompt) // 4, 40, "fake-limits", rewrite)


class GeminiLLM:
    def __init__(self, settings: Settings, client: httpx.AsyncClient | None = None) -> None:
        self.s = settings
        self.client = client or httpx.AsyncClient(
            base_url=settings.gemini_base_url.rstrip("/"),
            headers={"x-goog-api-key": settings.gemini_api_key.get_secret_value()},
            timeout=httpx.Timeout(None, connect=5),  # the policies above set the limit (#288)
        )
        self.gen_breaker = CircuitBreaker("gemini_generate", 5, 30)
        self.fallback_breaker = CircuitBreaker("gemini_fallback", 5, 30)
        self.embed_breaker = CircuitBreaker("gemini_embed", 5, 30)

    @staticmethod
    def _no_thinking(model: str) -> dict[str, Any]:
        """Grounded extraction needs no long reasoning; thinking tokens are billed as output.

        `thinkingBudget: 0` is a Gemini 2.x knob; newer models reject or ignore it, so they get
        their default.
        """
        if model.startswith("gemini-2"):
            return {"thinkingConfig": {"thinkingBudget": 0}}
        return {}

    async def _post(self, path: str, body: dict[str, Any]) -> dict[str, Any]:
        r = await self.client.post(path, json=body)
        if r.status_code == 429 or r.status_code >= 500:
            raise RetryableError(f"gemini {r.status_code}")
        if r.status_code >= 400:
            raise LLMRejectedError(r)
        data: dict[str, Any] = r.json()
        return data

    async def embed(self, texts: list[str]) -> list[list[float]]:
        model = f"models/{self.s.gemini_embed_model}"
        body = {
            "requests": [
                {
                    "model": model,
                    "content": {"parts": [{"text": t}]},
                    "outputDimensionality": self.s.embedding_dim,
                }
                for t in texts
            ]
        }
        data = await resilient(
            "gemini_embed",
            lambda: self._post(f"/{model}:batchEmbedContents", body),
            policy=EMBED_POLICY,
            breaker=self.embed_breaker,
        )
        # Truncated (non-3072) gemini embeddings are not unit-normalised; normalise for cosine.
        out = []
        for e in data["embeddings"]:
            v = e["values"]
            n = math.sqrt(sum(x * x for x in v)) or 1.0
            out.append([x / n for x in v])
        return out

    async def _generate(self, name: str, body: dict[str, Any]) -> tuple[dict[str, Any], str]:
        """Ask the main model; if it is unavailable, ask the fallback once. Returns the reply and
        the model that wrote it. A failing fallback never hides the original error."""

        def call(model: str) -> Callable[[], Awaitable[dict[str, Any]]]:
            config = {**body["generationConfig"], **self._no_thinking(model)}
            return lambda: self._post(
                f"/models/{model}:generateContent", {**body, "generationConfig": config}
            )

        main, fallback = self.s.gemini_model, self.s.gemini_fallback_model
        try:
            return await resilient(
                name,
                call(main),
                policy=MAIN_POLICY,
                breaker=self.gen_breaker,
            ), main
        except (RetryableError, CircuitOpenError, TimeoutError, httpx.TransportError) as exc:
            if not fallback or fallback == main:
                raise
            log.warning("llm_fallback", call=name, model=fallback, error=type(exc).__name__)
            try:
                return await resilient(
                    "gemini_fallback",
                    call(fallback),
                    policy=FALLBACK_POLICY,
                    breaker=self.fallback_breaker,
                ), fallback
            except (
                RetryableError,
                CircuitOpenError,
                TimeoutError,
                httpx.TransportError,
                LLMRejectedError,
            ) as second:
                log.warning("llm_fallback_failed", model=fallback, error=type(second).__name__)
                raise exc from second

    async def answer(self, system: str, prompt: str, n_sources: int) -> Generation:
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": 0.1,
                "responseMimeType": "application/json",
                "responseSchema": ANSWER_SCHEMA,
            },
        }
        data, model = await self._generate("gemini_generate", body)
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        usage = data.get("usageMetadata", {})
        return Generation(
            json.loads(text)["sentences"],
            int(usage.get("promptTokenCount", 0)),
            int(usage.get("candidatesTokenCount", 0)),
            model,
        )

    async def review_clause(
        self, system: str, prompt: str, clause: str, sources: list[tuple[str, str]]
    ) -> Judgement:
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": 0.0,
                "responseMimeType": "application/json",
                "responseSchema": REVIEW_SCHEMA,
            },
        }
        data, model = await self._generate("gemini_review", body)
        out = json.loads(data["candidates"][0]["content"]["parts"][0]["text"])
        usage = data.get("usageMetadata", {})
        return Judgement(
            str(out.get("verdict", "not_covered")),
            list(out.get("explanation", [])),
            str(out.get("quote", "")),
            int(usage.get("promptTokenCount", 0)),
            int(usage.get("candidatesTokenCount", 0)),
            model,
            str(out.get("suggestion", "")),
            {k: str(out[k])[:1000] for k in EXTRA_KEYS if out.get(k)}
            | _alternatives(out.get("alternatives")),
        )


_llm: LLM | None = None


def get_llm(settings: Settings) -> LLM:
    global _llm
    if _llm is None:
        _llm = (
            GeminiLLM(settings)
            if settings.llm_mode == "gemini"
            else FakeLLM(settings.embedding_dim)
        )
    return _llm
