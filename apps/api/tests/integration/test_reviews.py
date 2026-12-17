"""Contract review against real Postgres+pgvector (fake judge = numeric limits only)."""

from __future__ import annotations

import uuid
from typing import Any

import httpx
import pytest

from app.core.resilience import CircuitOpenError, RetryableError
from app.integrations import gemini

pytestmark = pytest.mark.integration

LAW = """Глава 4. Трудовой договор
Статья 36. Условие об испытательном сроке в трудовом договоре
2. Испытательный срок включается в трудовой стаж работника и не может превышать три месяца.

Глава 6. Рабочее время
Статья 68. Нормальная продолжительность рабочего времени
1. Нормальная продолжительность рабочего времени не должна превышать 40 часов в неделю.
2. В трудовом договоре может предусматриваться меньшая продолжительность рабочего времени.
"""

CONTRACT = """ТРУДОВОЙ ДОГОВОР № 17
1. Испытательный срок
1.1. Работнику устанавливается испытательный срок продолжительностью 6 месяцев.
2. Рабочее время
2.1. Продолжительность рабочего времени работника составляет 48 часов в неделю.
2.2. Стороны обязуются не разглашать коммерческую тайну.
"""


async def login(client: Any) -> dict[str, str]:
    r = await client.post("/v1/auth/dev-login", json={"email": f"r{uuid.uuid4().hex[:8]}@test.kz"})
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def setup(client: Any, h: dict[str, str], with_law: bool = True) -> tuple[str, str]:
    nb = (await client.post("/v1/notebooks", json={"title": "Договоры"}, headers=h)).json()["id"]
    if with_law:
        await client.post(
            f"/v1/notebooks/{nb}/sources/text",
            json={"title": "Трудовой кодекс РК", "text": LAW},
            headers=h,
        )
    src = await client.post(
        f"/v1/notebooks/{nb}/sources/text",
        json={"title": "Трудовой договор № 17", "text": CONTRACT},
        headers=h,
    )
    return nb, src.json()["id"]


async def test_review_flags_violations_with_cited_articles(client: Any) -> None:
    h = await login(client)
    nb, contract = await setup(client, h)
    r = await client.post(f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h)
    assert r.status_code == 202, r.text
    review = r.json()
    assert review["status"] == "done"
    assert review["clause_total"] == review["clause_done"] == 3
    assert (review["conflicts"], review["compliant"], review["not_covered"]) == (2, 0, 1)

    by_path = {f["path"]: f for f in review["findings"]}
    probation = by_path["1. Испытательный срок > п. 1.1"]
    assert probation["verdict"] == "conflict"
    assert probation["quote"] == "6 месяцев"
    assert "Статья 36" in probation["explanation"][0]["citations"][0]["path"]
    hours = by_path["2. Рабочее время > п. 2.1"]
    assert hours["verdict"] == "conflict"
    assert "Статья 68" in hours["explanation"][0]["citations"][0]["path"]
    # a conflict comes with a compliant rewrite of the clause; other verdicts never do (#263)
    assert hours["suggestion"] == (
        "2.1. Продолжительность рабочего времени работника составляет 40 часов в неделю."
    )
    assert probation["suggestion"] and "6 месяцев" not in probation["suggestion"]
    assert by_path["2. Рабочее время > п. 2.2"]["suggestion"] is None
    # citations never point back into the contract itself
    assert all(
        c["source_id"] != contract
        for f in review["findings"]
        for s in f["explanation"]
        for c in s["citations"]
    )
    assert CONTRACT[hours["char_start"] : hours["char_end"]] == hours["clause_text"]

    listed = (await client.get(f"/v1/notebooks/{nb}/reviews", headers=h)).json()["items"]
    assert [x["id"] for x in listed] == [review["id"]]
    assert listed[0]["conflicts"] == 2 and listed[0]["source_title"] == "Трудовой договор № 17"
    again = (await client.get(f"/v1/notebooks/{nb}/reviews/{review['id']}", headers=h)).json()
    assert again["findings"] == review["findings"]
    # #398: the contract names no dates, so none are made up
    assert again["signed_on"] is None and again["starts_on"] is None


async def test_review_needs_a_law_source(client: Any) -> None:
    h = await login(client)
    nb, contract = await setup(client, h, with_law=False)
    r = await client.post(f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h)
    assert r.status_code == 409 and r.json()["detail"] == "no_law_sources"


async def test_review_idor_and_foreign_source(client: Any) -> None:
    h, other = await login(client), await login(client)
    nb, contract = await setup(client, h)
    review = (
        await client.post(f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h)
    ).json()
    assert (
        await client.get(f"/v1/notebooks/{nb}/reviews/{review['id']}", headers=other)
    ).status_code == 404
    assert (await client.get(f"/v1/notebooks/{nb}/reviews", headers=other)).status_code == 404
    nb2, _ = await setup(client, other)
    # a source from someone else's notebook cannot be reviewed from mine
    r = await client.post(
        f"/v1/notebooks/{nb2}/reviews", json={"source_id": contract}, headers=other
    )
    assert r.status_code == 404 and r.json()["detail"] == "source_not_found"
    # and a review id cannot be read through another notebook
    assert (
        await client.get(f"/v1/notebooks/{nb2}/reviews/{review['id']}", headers=other)
    ).status_code == 404


async def test_viewer_can_read_but_not_start(client: Any) -> None:
    h, viewer = await login(client), await login(client)
    nb, contract = await setup(client, h)
    link = (
        await client.post(f"/v1/notebooks/{nb}/share-links", json={"role": "viewer"}, headers=h)
    ).json()
    accepted = await client.post(f"/v1/share-links/{link['token']}/accept", headers=viewer)
    assert accepted.json()["role"] == "viewer"
    assert (await client.get(f"/v1/notebooks/{nb}/reviews", headers=viewer)).status_code == 200
    r = await client.post(
        f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=viewer
    )
    assert r.status_code == 403


async def test_free_plan_review_quota(client: Any) -> None:
    h = await login(client)
    nb, contract = await setup(client, h)
    for _ in range(3):
        r = await client.post(
            f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h
        )
        assert r.status_code == 202
    r = await client.post(f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h)
    assert r.status_code == 402 and r.json()["detail"] == "review_quota_exceeded"
    usage = (await client.get("/v1/billing/usage", headers=h)).json()
    assert (usage["reviews_used"], usage["reviews_limit"]) == (3, 3)


async def test_llm_outage_marks_clauses_unchecked_not_ok(client: Any, monkeypatch: Any) -> None:
    async def down(*_: Any, **__: Any) -> Any:
        raise RetryableError("gemini 503")

    h = await login(client)
    nb, contract = await setup(client, h)
    monkeypatch.setattr(gemini.FakeLLM, "review_clause", down)
    review = (
        await client.post(f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h)
    ).json()
    # never silently "OK"; and a report where the model checked nothing is a failed review
    # (quota refunded), not a "done" one full of «не проверен» (#246)
    assert review["status"] == "failed" and review["error"] == "llm_unavailable", review
    assert review["conflicts"] == 0 and review["compliant"] == 0


async def test_clause_dropped_by_a_short_outage_is_asked_again(
    client: Any, monkeypatch: Any
) -> None:
    """#303: Gemini was overloaded for seconds and violating clauses stayed «не проверен»."""
    real = gemini.FakeLLM.review_clause
    asked: dict[str, int] = {}

    async def overloaded_once(self: Any, system: str, prompt: str, clause: str, src: Any) -> Any:
        asked[clause] = asked.get(clause, 0) + 1
        if "48 часов" in clause and asked[clause] == 1:
            raise CircuitOpenError("gemini_generate")
        return await real(self, system, prompt, clause, src)

    h = await login(client)
    nb, contract = await setup(client, h)
    monkeypatch.setattr(gemini.FakeLLM, "review_clause", overloaded_once)
    review = (
        await client.post(f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h)
    ).json()
    assert review["status"] == "done", review
    assert (review["unchecked"], review["conflicts"]) == (0, 2), review
    assert review["clause_done"] == review["clause_total"]
    assert sorted(asked.values())[-1] == 2  # only the dropped clause was asked twice
    assert sum(asked.values()) == len(asked) + 1


async def test_clause_that_never_gets_an_answer_stays_unchecked(
    client: Any, monkeypatch: Any
) -> None:
    """#303: the retries are bounded, and a clause without an answer is never shown as OK."""
    real = gemini.FakeLLM.review_clause
    calls = 0

    async def one_clause_down(self: Any, system: str, prompt: str, clause: str, src: Any) -> Any:
        nonlocal calls
        if "48 часов" in clause:
            calls += 1
            raise httpx.ReadError("connection reset")
        return await real(self, system, prompt, clause, src)

    h = await login(client)
    nb, contract = await setup(client, h)
    monkeypatch.setattr(gemini.FakeLLM, "review_clause", one_clause_down)
    review = (
        await client.post(f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h)
    ).json()
    assert review["status"] == "done", review
    assert (review["unchecked"], review["conflicts"]) == (1, 1), review
    assert calls == 3  # the first pass and two retry rounds


async def _usage(client: Any, h: dict[str, str]) -> int:
    return int((await client.get("/v1/billing/usage", headers=h)).json()["reviews_used"])


async def test_failed_review_gives_the_quota_unit_back(client: Any, monkeypatch: Any) -> None:
    """eng-review E1: a Gemini outage must not burn one of the 3 free reviews."""

    async def down(*_: Any, **__: Any) -> Any:
        raise RetryableError("gemini 503")

    h = await login(client)
    nb, contract = await setup(client, h)
    monkeypatch.setattr(gemini.FakeLLM, "embed", down)
    monkeypatch.setattr(gemini.FakeLLM, "review_clause", down)
    review = (
        await client.post(f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h)
    ).json()
    assert review["status"] == "failed"
    assert await _usage(client, h) == 0


async def test_review_runs_on_keywords_when_the_embedding_quota_is_out(
    client: Any, monkeypatch: Any
) -> None:
    """#246: an exhausted embedding quota must not stall or fail the review."""

    async def quota_out(*_: Any, **__: Any) -> Any:
        raise RetryableError("gemini 429")

    h = await login(client)
    nb, contract = await setup(client, h)
    monkeypatch.setattr(gemini.FakeLLM, "embed", quota_out)
    review = (
        await client.post(f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h)
    ).json()
    assert review["status"] == "done", review
    assert review["conflicts"] >= 1, review
    assert await _usage(client, h) == 1


async def test_review_stuck_after_worker_death_is_failed_and_refunded(client: Any) -> None:
    """eng-review E2: a review whose worker died must not spin in the UI forever."""
    from datetime import UTC, datetime, timedelta

    from app.db import get_sessionmaker
    from app.models import ContractReview, ReviewStatus

    h = await login(client)
    nb, contract = await setup(client, h)
    review = (
        await client.post(f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h)
    ).json()
    assert await _usage(client, h) == 1
    async with get_sessionmaker()() as s:  # simulate: worker killed mid-run an hour ago
        row = await s.get(ContractReview, uuid.UUID(review["id"]))
        assert row is not None
        row.status, row.finished_at = ReviewStatus.running, None
        row.created_at = datetime.now(UTC) - timedelta(hours=1)
        await s.commit()

    got = (await client.get(f"/v1/notebooks/{nb}/reviews/{review['id']}", headers=h)).json()
    assert got["status"] == "failed" and got["error"] == "timed_out"
    assert await _usage(client, h) == 0
    listed = (await client.get(f"/v1/notebooks/{nb}/reviews", headers=h)).json()["items"]
    assert next(r for r in listed if r["id"] == review["id"])["status"] == "failed"


async def test_finding_decisions_and_notes_persist(client: Any) -> None:
    """#273: accept / dismiss / reopen a finding and keep a note; editors only; no IDOR."""
    h, viewer, other = await login(client), await login(client), await login(client)
    nb, contract = await setup(client, h)
    review = (
        await client.post(f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h)
    ).json()
    f = next(x for x in review["findings"] if x["verdict"] == "conflict")
    assert f["decision"] == "open" and f["note"] is None
    url = f"/v1/notebooks/{nb}/reviews/{review['id']}/findings/{f['id']}"

    r = await client.patch(
        url, json={"decision": "accepted", "note": "  Исправить до 20.12  "}, headers=h
    )
    assert r.status_code == 200, r.text
    got = next(x for x in r.json()["findings"] if x["id"] == f["id"])
    assert (got["decision"], got["note"]) == ("accepted", "Исправить до 20.12")
    assert got["decided_at"] is not None
    # a note alone keeps the decision; reading again shows what was saved
    await client.patch(url, json={"note": "Юрист согласен"}, headers=h)
    again = (await client.get(f"/v1/notebooks/{nb}/reviews/{review['id']}", headers=h)).json()
    got = next(x for x in again["findings"] if x["id"] == f["id"])
    assert (got["decision"], got["note"]) == ("accepted", "Юрист согласен")
    # reopen clears the decision; "" clears the note
    r = await client.patch(url, json={"decision": "open", "note": ""}, headers=h)
    got = next(x for x in r.json()["findings"] if x["id"] == f["id"])
    assert (got["decision"], got["note"], got["decided_at"]) == ("open", None, None)
    bad = await client.patch(url, json={"decision": "maybe"}, headers=h)
    assert bad.status_code == 422

    # a viewer sees decisions but cannot change them; a stranger cannot even find the finding
    link = (
        await client.post(f"/v1/notebooks/{nb}/share-links", json={"role": "viewer"}, headers=h)
    ).json()
    await client.post(f"/v1/share-links/{link['token']}/accept", headers=viewer)
    assert (
        await client.patch(url, json={"decision": "dismissed"}, headers=viewer)
    ).status_code == 403
    assert (
        await client.patch(url, json={"decision": "dismissed"}, headers=other)
    ).status_code == 404
    # the finding id cannot be reached through another notebook or another review
    nb2, _ = await setup(client, other)
    foreign = f"/v1/notebooks/{nb2}/reviews/{review['id']}/findings/{f['id']}"
    assert (
        await client.patch(foreign, json={"decision": "dismissed"}, headers=other)
    ).status_code == 404
    wrong_review = f"/v1/notebooks/{nb}/reviews/{uuid.uuid4()}/findings/{f['id']}"
    r = await client.patch(wrong_review, json={"decision": "dismissed"}, headers=h)
    assert r.status_code == 404 and r.json()["detail"] == "finding_not_found"


CONSUMER_LAW = """Глава 6. Защита прав потребителей
Статья 42-4. Обращение потребителя к продавцу
2. Срок рассмотрения претензии потребителя не может превышать 10 дней.
"""


async def _claim_review(client: Any, h: dict[str, str], parties: str) -> dict[str, Any]:
    nb = (await client.post("/v1/notebooks", json={"title": "Претензии"}, headers=h)).json()["id"]
    await client.post(
        f"/v1/notebooks/{nb}/sources/text",
        json={"title": "Закон «О защите прав потребителей»", "text": CONSUMER_LAW},
        headers=h,
    )
    text = (
        f"ДОГОВОР КУПЛИ-ПРОДАЖИ № 4\n{parties} заключили настоящий договор.\n"
        "2. Претензии\n2.1. Срок рассмотрения претензии покупателя составляет 30 дней.\n"
    )
    src = await client.post(
        f"/v1/notebooks/{nb}/sources/text", json={"title": "Договор", "text": text}, headers=h
    )
    r = await client.post(
        f"/v1/notebooks/{nb}/reviews", json={"source_id": src.json()["id"]}, headers=h
    )
    return dict(r.json())


async def test_consumer_law_judges_a_consumer_contract_only(client: Any) -> None:
    """#390: the benchmark caught the consumer law applied between two companies."""
    h = await login(client)
    b2c = await _claim_review(client, h, "ИП «Бета» (Продавец) и физическое лицо (Покупатель)")
    clause = next(f for f in b2c["findings"] if f["kind"] == "clause")
    assert clause["verdict"] == "conflict"
    b2b = await _claim_review(client, h, "ТОО «Гамма» (Продавец) и ТОО «Дельта» (Покупатель)")
    clause = next(f for f in b2b["findings"] if f["kind"] == "clause")
    assert clause["verdict"] != "conflict"
    assert not [c for s in clause["explanation"] for c in s["citations"]]
