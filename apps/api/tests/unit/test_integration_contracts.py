"""Contract tests for external APIs with deterministic mocks (no live network in CI)."""

from __future__ import annotations

import json

import httpx
import pytest
import respx
from pydantic import SecretStr

from app.core.config import Settings
from app.core.resilience import CircuitOpenError, RetryableError, RetryPolicy
from app.integrations import polar, telegram
from app.integrations.gemini import BASE, GeminiLLM
from app.models import Plan


def settings(**kw: object) -> Settings:
    return Settings(gemini_api_key=SecretStr("k"), **kw)  # type: ignore[arg-type]


@respx.mock
async def test_gemini_embed_request_shape_and_normalisation() -> None:
    route = respx.post(f"{BASE}/models/gemini-embedding-001:batchEmbedContents").mock(
        return_value=httpx.Response(200, json={"embeddings": [{"values": [3.0, 4.0]}]})
    )
    vecs = await GeminiLLM(settings()).embed(["Статья 54"])
    body = json.loads(route.calls[0].request.content)
    assert body["requests"][0]["outputDimensionality"] == 768
    assert route.calls[0].request.headers["x-goog-api-key"] == "k"
    assert vecs == [[0.6, 0.8]]


@respx.mock
async def test_gemini_answer_parses_structured_output_and_retries_on_503() -> None:
    payload = {"sentences": [{"text": "Нельзя.", "sources": [1]}]}
    route = respx.post(f"{BASE}/models/gemini-3.5-flash-lite:generateContent").mock(
        side_effect=[
            httpx.Response(503),
            httpx.Response(
                200,
                json={
                    "candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}],
                    "usageMetadata": {"promptTokenCount": 900, "candidatesTokenCount": 40},
                },
            ),
        ]
    )
    gen = await GeminiLLM(settings()).answer("sys", "prompt", 1)
    sent = json.loads(route.calls[1].request.content)
    assert sent["generationConfig"]["responseMimeType"] == "application/json"
    assert "thinkingConfig" not in sent["generationConfig"]
    assert gen.sentences == payload["sentences"] and gen.prompt_tokens == 900
    assert route.call_count == 2


@respx.mock
async def test_gemini_circuit_opens_after_repeated_failures() -> None:
    respx.post(f"{BASE}/models/gemini-3.5-flash-lite:generateContent").mock(
        return_value=httpx.Response(500)
    )
    llm = GeminiLLM(settings(gemini_fallback_model=""))
    llm.gen_breaker.failure_threshold = 2
    with pytest.raises(RetryableError):
        await llm.answer("s", "p", 1)
    with pytest.raises(CircuitOpenError):
        await llm.answer("s", "p", 1)


@respx.mock
async def test_gemini_overloaded_main_model_falls_back_to_the_second() -> None:
    """#286: prod got 503 from the main model and left contract clauses unchecked."""
    main = respx.post(f"{BASE}/models/gemini-3.5-flash-lite:generateContent").mock(
        return_value=httpx.Response(503)
    )
    verdict = {"verdict": "conflict", "explanation": [], "quote": "6 месяцев"}
    reply = {"candidates": [{"content": {"parts": [{"text": json.dumps(verdict)}]}}]}
    second = respx.post(f"{BASE}/models/gemini-3.5-flash:generateContent").mock(
        return_value=httpx.Response(200, json=reply)
    )
    j = await GeminiLLM(settings()).review_clause("s", "p", "clause", [])
    assert (j.verdict, j.model) == ("conflict", "gemini-3.5-flash")
    assert (main.call_count, second.call_count) == (2, 1)


@pytest.mark.parametrize("status", [404, 503])
@respx.mock
async def test_gemini_failing_fallback_keeps_the_original_error(status: int) -> None:
    respx.post(f"{BASE}/models/gemini-3.5-flash-lite:generateContent").mock(
        return_value=httpx.Response(429)
    )
    respx.post(f"{BASE}/models/gemini-3.5-flash:generateContent").mock(
        return_value=httpx.Response(status)
    )
    with pytest.raises(RetryableError, match="429"):
        await GeminiLLM(settings()).answer("s", "p", 1)


@respx.mock
async def test_gemini_client_does_not_cut_replies_before_the_retry_policy() -> None:
    """#288: httpx's default 5 s read timeout won over the policy and clauses stayed unchecked."""
    reply = {"candidates": [{"content": {"parts": [{"text": '{"sentences": []}'}]}}]}
    route = respx.post(f"{BASE}/models/gemini-3.5-flash-lite:generateContent").mock(
        return_value=httpx.Response(200, json=reply)
    )
    await GeminiLLM(settings()).answer("s", "p", 1)
    assert route.calls[0].request.extensions["timeout"]["read"] is None


def test_gemini_worst_case_fits_the_ingress_and_the_review_job() -> None:
    from app.integrations.gemini import EMBED_POLICY, FALLBACK_POLICY, MAIN_POLICY

    def longest(p: RetryPolicy) -> float:
        waits = sum(min(p.max_delay_s, p.base_delay_s * 2**a) for a in range(p.attempts - 1))
        return p.attempts * p.timeout_s + waits

    generate = longest(MAIN_POLICY) + longest(FALLBACK_POLICY)
    assert longest(EMBED_POLICY) + generate < 60  # ingress proxy-read-timeout
    s = settings()
    assert s.review_max_clauses / s.review_concurrency * generate < 600  # arq job_timeout
    # a retry round (#303) starts no call after the budget, so the last one ends inside the job
    assert s.review_retry_budget_s + generate < 600


def test_review_retry_waits_until_the_circuit_breaker_can_close(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """#303: asking again sooner would only meet the open breaker."""
    monkeypatch.delenv("ZN_REVIEW_RETRY_WAIT_S", raising=False)  # conftest sets 0 for speed
    llm = GeminiLLM(settings())
    for breaker in (llm.gen_breaker, llm.fallback_breaker):
        assert settings().review_retry_wait_s > breaker.reset_after_s


@respx.mock
async def test_polar_checkout_contract() -> None:
    route = respx.post("https://sandbox-api.polar.sh/v1/checkouts/").mock(
        return_value=httpx.Response(201, json={"url": "https://sandbox.polar.sh/checkout/abc"})
    )
    s = settings(
        polar_mode="sandbox", polar_product_pro="prod_pro", polar_access_token=SecretStr("tok")
    )
    url = await polar.create_checkout(
        s, plan=Plan.pro, user_id="u1", email="a@b.kz", utm_source="dm"
    )
    body = json.loads(route.calls[0].request.content)
    assert url.endswith("/abc")
    assert body["products"] == ["prod_pro"] and body["metadata"]["user_id"] == "u1"
    assert route.calls[0].request.headers["authorization"] == "Bearer tok"


@respx.mock
async def test_polar_422_names_the_fields_but_not_the_values() -> None:
    """#315: a 422 logs which fields Polar rejected, never their values (the email is PII)."""
    route = respx.post("https://sandbox-api.polar.sh/v1/checkouts/").mock(
        return_value=httpx.Response(
            422,
            json={
                "detail": [
                    {
                        "loc": ["body", "customer_email"],
                        "type": "value_error",
                        "msg": "bad",
                        "input": "e@x.kz",
                    }
                ]
            },
        )
    )
    s = settings(polar_mode="sandbox", polar_product_pro="p", polar_access_token=SecretStr("tok"))
    with pytest.raises(polar.PolarRejectedError) as err:
        await polar.create_checkout(s, plan=Plan.pro, user_id="u", email="e@x.kz", utm_source=None)
    assert err.value.reasons == ["body.customer_email:value_error"]
    assert "e@x.kz" not in " ".join(err.value.reasons)
    body = json.loads(route.calls[0].request.content)
    assert "utm_source" not in body["metadata"]  # no empty metadata strings


@respx.mock
async def test_polar_rejection_is_not_a_crash_and_readiness_needs_all_keys() -> None:
    """#292: a 401 from Polar (wrong token) is a typed error the route turns into 502."""
    respx.post("https://sandbox-api.polar.sh/v1/checkouts/").mock(
        return_value=httpx.Response(401, json={"detail": "invalid token"})
    )
    s = settings(
        polar_mode="sandbox",
        polar_product_pro="p",
        polar_product_team="t",
        polar_access_token=SecretStr("bad"),
    )
    assert polar.ready(s)
    with pytest.raises(polar.PolarRejectedError) as err:
        await polar.create_checkout(s, plan=Plan.pro, user_id="u", email="e@x.kz", utm_source=None)
    assert err.value.status == 401
    assert polar.ready(settings(polar_mode="fake"))
    assert not polar.ready(settings(polar_mode="production"))  # no token
    assert not polar.ready(
        settings(
            polar_mode="sandbox",
            polar_access_token=SecretStr("t"),
            polar_product_pro="p",
            polar_product_team="",
        )
    )


async def test_polar_fake_mode_never_calls_network() -> None:
    url = await polar.create_checkout(
        settings(polar_mode="fake"), plan=Plan.team, user_id="u", email="e@x.kz", utm_source=None
    )
    assert "/billing/checkout?plan=team" in url
    assert polar.plan_for_product(settings(polar_product_team="t"), "t") == Plan.team
    assert polar.plan_for_product(settings(), "") is None


@respx.mock
async def test_telegram_send_live_contract_and_truncation() -> None:
    route = respx.post("https://api.telegram.org/botT/sendMessage").mock(
        return_value=httpx.Response(200, json={"ok": True})
    )
    await telegram.send_message(
        settings(telegram_mode="live", telegram_bot_token=SecretStr("T")), 42, "x" * 5000
    )
    body = json.loads(route.calls[0].request.content)
    assert body["chat_id"] == 42 and len(body["text"]) == 4096


@respx.mock
async def test_gemini_4xx_surfaces_google_reason_not_fetch_error() -> None:
    """Regression #208: a 403 from Gemini was reported as fetch_http_403 (the user's link)."""
    from app.integrations.gemini import LLMRejectedError

    respx.post(f"{BASE}/models/gemini-embedding-001:batchEmbedContents").mock(
        return_value=httpx.Response(
            403,
            json={
                "error": {
                    "code": 403,
                    "message": "Method doesn't allow unregistered callers",
                    "status": "PERMISSION_DENIED",
                    "details": [
                        {
                            "@type": "type.googleapis.com/google.rpc.ErrorInfo",
                            "reason": "API_KEY_SERVICE_BLOCKED",
                        }
                    ],
                }
            },
        )
    )
    with pytest.raises(LLMRejectedError) as ei:
        await GeminiLLM(settings()).embed(["x"])
    assert ei.value.code == "llm_http_403:API_KEY_SERVICE_BLOCKED"
    assert ei.value.detail == "Method doesn't allow unregistered callers"


@respx.mock
async def test_gemini_4xx_without_json_body_still_has_code() -> None:
    from app.integrations.gemini import LLMRejectedError

    respx.post(f"{BASE}/models/gemini-embedding-001:batchEmbedContents").mock(
        return_value=httpx.Response(400, text="<html>nope</html>")
    )
    with pytest.raises(LLMRejectedError) as ei:
        await GeminiLLM(settings()).embed(["x"])
    assert ei.value.code == "llm_http_400"


@respx.mock
async def test_gemini_base_url_is_configurable_for_the_relay() -> None:
    """#215: prod calls Gemini through a relay because Google blocks Yandex Cloud egress."""
    route = respx.post(
        "https://relay.example/v1beta/models/gemini-embedding-001:batchEmbedContents"
    ).mock(return_value=httpx.Response(200, json={"embeddings": [{"values": [1.0, 0.0]}]}))
    llm = GeminiLLM(settings(gemini_base_url="https://relay.example/v1beta/"))
    assert await llm.embed(["x"]) == [[1.0, 0.0]]
    assert route.calls[0].request.headers["x-goog-api-key"] == "k"


def test_thinking_budget_only_sent_to_gemini_2_models() -> None:
    assert GeminiLLM._no_thinking("gemini-2.5-flash") == {"thinkingConfig": {"thinkingBudget": 0}}
    assert GeminiLLM._no_thinking("gemini-3.5-flash-lite") == {}
