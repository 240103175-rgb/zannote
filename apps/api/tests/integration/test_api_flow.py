"""End-to-end API behaviour against real Postgres+pgvector and Redis (fake LLM/payments)."""

from __future__ import annotations

import json
import time
import uuid
from typing import Any

import pytest

from app.core.security import sign_standard_webhook

pytestmark = pytest.mark.integration

LABOR_CODE = """Глава 9. Прекращение трудового договора
Статья 52. Расторжение трудового договора по инициативе работодателя
1. Трудовой договор может быть расторгнут работодателем в случае ликвидации работодателя.
2. Не допускается расторжение трудового договора по инициативе работодателя в период временной нетрудоспособности работника и в период пребывания работника в отпуске.

Статья 53. Расторжение трудового договора по инициативе работника
1. Работник вправе расторгнуть трудовой договор по своей инициативе, предупредив работодателя письменно не менее чем за один месяц.
"""


async def login(client: Any, email: str | None = None) -> dict[str, str]:
    r = await client.post(
        "/v1/auth/dev-login", json={"email": email or f"u{uuid.uuid4().hex[:8]}@test.kz"}
    )
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def notebook_with_code(client: Any, h: dict[str, str]) -> str:
    nb = (await client.post("/v1/notebooks", json={"title": "Трудовые споры"}, headers=h)).json()
    r = await client.post(
        f"/v1/notebooks/{nb['id']}/sources/text",
        json={"title": "Трудовой кодекс РК", "text": LABOR_CODE},
        headers=h,
    )
    assert r.status_code == 202, r.text
    return str(nb["id"])


async def test_unauthenticated_is_401(client: Any) -> None:
    assert (await client.get("/v1/notebooks")).status_code == 401


async def test_core_flow_cited_answer(client: Any) -> None:
    h = await login(client)
    nb = await notebook_with_code(client, h)
    sources = (await client.get(f"/v1/notebooks/{nb}/sources", headers=h)).json()["items"]
    assert sources[0]["status"] == "ready" and sources[0]["chunk_count"] >= 2

    r = await client.post(
        f"/v1/notebooks/{nb}/questions",
        json={"text": "Можно ли расторгнуть договор в период нетрудоспособности работника?"},
        headers=h,
    )
    assert r.status_code == 201, r.text
    ans = r.json()
    assert ans["status"] == "ok"
    assert all(s["citations"] for s in ans["sentences"])
    assert any("Статья 52" in c["path"] for s in ans["sentences"] for c in s["citations"])

    chunk_id = ans["sentences"][0]["citations"][0]["chunk_id"]
    chunk = (await client.get(f"/v1/notebooks/{nb}/chunks/{chunk_id}", headers=h)).json()
    assert LABOR_CODE[chunk["char_start"] : chunk["char_end"]] == chunk["text"]


async def test_unrelated_question_refuses(client: Any) -> None:
    h = await login(client)
    nb = await notebook_with_code(client, h)
    r = await client.post(
        f"/v1/notebooks/{nb}/questions", json={"text": "Какая погода в Токио?"}, headers=h
    )
    assert r.json()["status"] == "insufficient_context"
    assert r.json()["sentences"] == []


async def test_idor_other_user_gets_404(client: Any) -> None:
    owner = await login(client)
    nb = await notebook_with_code(client, owner)
    intruder = await login(client)
    assert (await client.get(f"/v1/notebooks/{nb}", headers=intruder)).status_code == 404
    r = await client.post(
        f"/v1/notebooks/{nb}/questions", json={"text": "статья 52"}, headers=intruder
    )
    assert r.status_code == 404


async def test_share_link_viewer_can_ask_but_not_edit(client: Any) -> None:
    owner = await login(client)
    nb = await notebook_with_code(client, owner)
    link = (
        await client.post(f"/v1/notebooks/{nb}/share-links", json={"role": "viewer"}, headers=owner)
    ).json()
    viewer = await login(client)
    assert (await client.post(f"/v1/share-links/{link['token']}/accept", headers=viewer)).json()[
        "role"
    ] == "viewer"
    r = await client.post(
        f"/v1/notebooks/{nb}/sources/text", json={"title": "x", "text": "x" * 50}, headers=viewer
    )
    assert r.status_code == 403
    r = await client.post(
        f"/v1/notebooks/{nb}/questions", json={"text": "статья 53 работник"}, headers=viewer
    )
    assert r.status_code == 201


async def test_duplicate_source_conflict(client: Any) -> None:
    h = await login(client)
    nb = await notebook_with_code(client, h)
    r = await client.post(
        f"/v1/notebooks/{nb}/sources/text", json={"title": "again", "text": LABOR_CODE}, headers=h
    )
    assert r.status_code == 409


async def test_adilet_kind_requires_adilet_host(client: Any) -> None:
    h = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "t"}, headers=h)).json()["id"]
    r = await client.post(
        f"/v1/notebooks/{nb}/sources/url",
        json={"kind": "adilet", "url": "https://evil.example.com/x"},
        headers=h,
    )
    assert r.status_code == 422


async def test_free_plan_notebook_quota(client: Any) -> None:
    h = await login(client)
    for i in range(3):
        assert (
            await client.post("/v1/notebooks", json={"title": f"n{i}"}, headers=h)
        ).status_code == 201
    r = await client.post("/v1/notebooks", json={"title": "n4"}, headers=h)
    assert r.status_code == 402


def _polar_headers(body: bytes, event_id: str) -> dict[str, str]:
    import base64

    ts = str(int(time.time()))
    secret = base64.b64encode(b"whsec_dev").decode()
    return {
        "webhook-id": event_id,
        "webhook-timestamp": ts,
        "webhook-signature": sign_standard_webhook(secret, event_id, ts, body),
        "content-type": "application/json",
    }


async def test_polar_webhook_upgrades_plan_idempotently(client: Any) -> None:
    h = await login(client)
    me = (await client.get("/v1/me", headers=h)).json()
    body = json.dumps(
        {
            "type": "subscription.active",
            "data": {
                "id": f"sub_{uuid.uuid4().hex[:6]}",
                "status": "active",
                "product_id": "prod_pro",
                "metadata": {"user_id": me["id"]},
                "current_period_end": "2027-01-11T00:00:00Z",
            },
        }
    ).encode()
    eid = f"evt_{uuid.uuid4().hex}"
    r1 = await client.post("/v1/webhooks/polar", content=body, headers=_polar_headers(body, eid))
    r2 = await client.post("/v1/webhooks/polar", content=body, headers=_polar_headers(body, eid))
    assert r1.json() == {"ok": True, "duplicate": False}
    assert r2.json()["duplicate"] is True
    assert (await client.get("/v1/billing/usage", headers=h)).json()["plan"] == "pro"


async def test_polar_webhook_bad_signature(client: Any) -> None:
    body = b'{"type":"subscription.active","data":{}}'
    hdrs = _polar_headers(body, "evt_x")
    hdrs["webhook-signature"] = "v1,AAAA"
    assert (await client.post("/v1/webhooks/polar", content=body, headers=hdrs)).status_code == 401


async def test_telegram_link_and_ask(client: Any) -> None:
    from app.integrations import telegram

    h = await login(client)
    await notebook_with_code(client, h)
    link = (await client.post("/v1/telegram/link", headers=h)).json()["deep_link"]
    token = link.split("start=")[1]
    secret = {"X-Telegram-Bot-Api-Secret-Token": "tg-dev-secret"}
    chat = 900000 + int(time.time()) % 10000

    def upd(text: str) -> dict[str, Any]:
        return {
            "update_id": uuid.uuid4().int % 10**9,
            "message": {"text": text, "chat": {"id": chat}},
        }

    assert (await client.post("/v1/webhooks/telegram", json=upd("/start x"))).status_code == 401
    await client.post("/v1/webhooks/telegram", json=upd(f"/start {token}"), headers=secret)
    await client.post(
        "/v1/webhooks/telegram", json=upd("увольнение в период нетрудоспособности"), headers=secret
    )
    replies = [t for c, t in telegram.SENT if c == chat]
    assert "Готово" in replies[0]
    assert "Статья 52" in replies[1]


async def test_publish_answer_public_page(client: Any) -> None:
    h = await login(client)
    nb = await notebook_with_code(client, h)
    ans = (
        await client.post(
            f"/v1/notebooks/{nb}/questions",
            json={"text": "предупредить работодателя за месяц расторгнуть"},
            headers=h,
        )
    ).json()
    pub = (await client.post(f"/v1/answers/{ans['id']}/publish", headers=h)).json()
    page = await client.get(f"/v1/public/answers/{pub['public_slug']}")
    assert page.status_code == 200 and page.json()["sentences"]
    other = await login(client)
    assert (await client.post(f"/v1/answers/{ans['id']}/publish", headers=other)).status_code == 404


async def test_logout_clears_cookie(client: Any) -> None:
    r = await client.post("/v1/auth/logout")
    assert r.status_code == 204
    cleared = r.headers.get_list("set-cookie")
    assert any(c.startswith("zn_session=") for c in cleared)
    assert any(c.startswith("zn_signed_in=") for c in cleared)


async def test_google_callback_rejects_bad_state(client: Any) -> None:
    r = await client.get(
        "/v1/auth/google/callback",
        params={"code": "c", "state": "forged"},
        cookies={"zn_oauth_state": "real"},
    )
    assert r.status_code == 400


async def test_google_callback_creates_user_and_session(client: Any) -> None:
    import respx
    from httpx import Response

    with respx.mock(assert_all_called=True) as mock:
        mock.post("https://oauth2.googleapis.com/token").mock(
            return_value=Response(200, json={"id_token": "idt"})
        )
        mock.get("https://oauth2.googleapis.com/tokeninfo").mock(
            return_value=Response(
                200,
                json={
                    "aud": "",
                    "sub": f"g-{uuid.uuid4().hex[:8]}",
                    "email": f"g{uuid.uuid4().hex[:6]}@co.kz",
                    "email_verified": "true",
                    "name": "Айгерим",
                },
            )
        )
        r = await client.get(
            "/v1/auth/google/callback",
            params={"code": "c", "state": "s"},
            cookies={"zn_oauth_state": "s"},
        )
    assert r.status_code == 307 and r.headers["location"].endswith("/app")
    assert "zn_session=" in r.headers["set-cookie"]
    hint = next(c for c in r.headers.get_list("set-cookie") if c.startswith("zn_signed_in="))
    assert "HttpOnly" not in hint and hint.startswith("zn_signed_in=1")


async def test_health_endpoints(client: Any) -> None:
    assert (await client.get("/healthz")).json() == {"status": "ok"}
    assert (await client.get("/readyz")).json() == {"db": "ok", "redis": "ok"}
    assert b"zn_http_request_duration_seconds" in (await client.get("/metrics")).content


async def test_file_upload_docx_and_rejections(client: Any) -> None:
    import io

    import docx

    h = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "files"}, headers=h)).json()["id"]
    d = docx.Document()
    for line in LABOR_CODE.splitlines():
        d.add_paragraph(line)
    buf = io.BytesIO()
    d.save(buf)
    r = await client.post(
        f"/v1/notebooks/{nb}/sources/file",
        headers=h,
        files={"file": ("contract.docx", buf.getvalue())},
    )
    assert r.status_code == 202 and r.json()["kind"] == "docx"
    src = (await client.get(f"/v1/notebooks/{nb}/sources", headers=h)).json()["items"][0]
    assert src["status"] == "ready" and src["chunk_count"] >= 2
    bad = await client.post(
        f"/v1/notebooks/{nb}/sources/file", headers=h, files={"file": ("x.exe", b"MZ")}
    )
    assert bad.status_code == 415
    # retry and delete
    assert (
        await client.post(f"/v1/notebooks/{nb}/sources/{src['id']}/retry", headers=h)
    ).status_code == 202
    assert (
        await client.delete(f"/v1/notebooks/{nb}/sources/{src['id']}", headers=h)
    ).status_code == 204
    assert (await client.get(f"/v1/notebooks/{nb}/sources", headers=h)).json()["items"] == []


async def test_adilet_source_ingested_through_mocked_fetch(client: Any, monkeypatch: Any) -> None:
    from app.integrations import fetcher

    async def fake_fetch(url: str, client: Any = None) -> fetcher.Fetched:
        return fetcher.Fetched(title="Трудовой кодекс РК", text=LABOR_CODE, final_url=url)

    monkeypatch.setattr("app.services.ingestion.fetch_document", fake_fetch)
    h = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "adilet"}, headers=h)).json()["id"]
    r = await client.post(
        f"/v1/notebooks/{nb}/sources/url",
        headers=h,
        json={"kind": "adilet", "url": "https://adilet.zan.kz/rus/docs/K1500000414"},
    )
    assert r.status_code == 202
    src = (await client.get(f"/v1/notebooks/{nb}/sources", headers=h)).json()["items"][0]
    assert src["status"] == "ready" and src["title"] == "Трудовой кодекс РК"


async def test_rename_delete_notebook_and_usage(client: Any) -> None:
    h = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "old"}, headers=h)).json()["id"]
    assert (await client.patch(f"/v1/notebooks/{nb}", json={"title": "new"}, headers=h)).json()[
        "title"
    ] == "new"
    assert len((await client.get("/v1/notebooks", headers=h)).json()["items"]) == 1
    usage = (await client.get("/v1/billing/usage", headers=h)).json()
    assert usage["plan"] == "free" and usage["notebooks_used"] == 1
    assert (await client.post("/v1/billing/checkout", json={"plan": "pro"}, headers=h)).json()[
        "checkout_url"
    ]
    assert (await client.delete(f"/v1/notebooks/{nb}", headers=h)).status_code == 204
    assert (await client.get(f"/v1/notebooks/{nb}", headers=h)).status_code == 404


async def test_provider_refusal_is_llm_unavailable_not_500(client: Any, monkeypatch: Any) -> None:
    """Regression #218: a Gemini 4xx on generation crashed POST /questions with a 500."""
    import httpx

    from app.integrations.gemini import FakeLLM, LLMRejectedError

    async def refuse(*_: Any, **__: Any) -> Any:
        req = httpx.Request("POST", "https://relay.example/v1beta/models/m:generateContent")
        raise LLMRejectedError(
            httpx.Response(400, json={"error": {"status": "INVALID_ARGUMENT"}}, request=req)
        )

    monkeypatch.setattr(FakeLLM, "answer", refuse)
    h = await login(client)
    nb = await notebook_with_code(client, h)
    r = await client.post(
        f"/v1/notebooks/{nb}/questions",
        json={"text": "Можно ли расторгнуть договор в период нетрудоспособности работника?"},
        headers=h,
    )
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "llm_unavailable"


async def _questions_used(client: Any, h: dict[str, str]) -> int:
    return int((await client.get("/v1/billing/usage", headers=h)).json()["questions_used"])


async def test_question_is_asked_again_after_a_short_overload(
    client: Any, monkeypatch: Any
) -> None:
    """#307: Gemini answered 503 for seconds and the question got no answer."""
    from app.core.resilience import RetryableError
    from app.integrations.gemini import FakeLLM

    real, calls = FakeLLM.answer, 0

    async def overloaded_once(self: Any, system: str, prompt: str, n_sources: int) -> Any:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise RetryableError("gemini 503")
        return await real(self, system, prompt, n_sources)

    monkeypatch.setattr(FakeLLM, "answer", overloaded_once)
    h = await login(client)
    nb = await notebook_with_code(client, h)
    r = await client.post(
        f"/v1/notebooks/{nb}/questions",
        json={"text": "Можно ли расторгнуть договор в период нетрудоспособности работника?"},
        headers=h,
    )
    assert (r.status_code, r.json()["status"], calls) == (201, "ok", 2), r.text
    assert await _questions_used(client, h) == 1


async def test_question_without_an_answer_is_given_back(client: Any, monkeypatch: Any) -> None:
    """#307: the retry is bounded; a dropped connection is no 500 and costs no question."""
    import httpx

    from app.integrations.gemini import FakeLLM

    calls = 0

    async def down(*_: Any, **__: Any) -> Any:
        nonlocal calls
        calls += 1
        raise httpx.ReadError("connection reset")

    monkeypatch.setattr(FakeLLM, "answer", down)
    h = await login(client)
    nb = await notebook_with_code(client, h)
    r = await client.post(
        f"/v1/notebooks/{nb}/questions",
        json={"text": "Можно ли расторгнуть договор в период нетрудоспособности работника?"},
        headers=h,
    )
    assert (r.status_code, r.json()["status"], calls) == (201, "llm_unavailable", 3), r.text
    assert await _questions_used(client, h) == 0
