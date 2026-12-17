"""#404: undo is stored on the server, survives a reload and never erases history."""

from __future__ import annotations

from typing import Any

from tests.integration.test_reviews import login, setup


async def _review(client: Any, h: dict[str, str]) -> tuple[str, dict[str, Any]]:
    nb, contract = await setup(client, h)
    r = await client.post(f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h)
    return nb, r.json()


def _decision(review: dict[str, Any], fid: str) -> str:
    return str(next(x for x in review["findings"] if x["id"] == fid)["decision"])


async def test_undo_walks_back_and_is_logged(client: Any) -> None:
    h = await login(client)
    nb, review = await _review(client, h)
    f = next(x for x in review["findings"] if x["verdict"] == "conflict")
    base = f"/v1/notebooks/{nb}/reviews/{review['id']}"
    url = f"{base}/findings/{f['id']}"

    assert (await client.post(f"{url}/undo", headers=h)).status_code == 409  # nothing yet
    await client.patch(url, json={"decision": "deferred"}, headers=h)
    await client.patch(url, json={"decision": "dismissed", "reject_reason": "нет"}, headers=h)

    # undo after a "reload": the server knows the history, not the browser
    r = await client.post(f"{url}/undo", headers=h)
    assert r.status_code == 200, r.text
    assert _decision(r.json(), f["id"]) == "deferred"
    again = (await client.get(base, headers=h)).json()
    assert _decision(again, f["id"]) == "deferred"
    r = await client.post(f"{url}/undo", headers=h)
    assert _decision(r.json(), f["id"]) == "open"
    assert (await client.post(f"{url}/undo", headers=h)).status_code == 409

    # history keeps both decisions and both undos; counters follow the stored decision
    events = (await client.get(f"{base}/events", headers=h)).json()["items"]
    mine = [e for e in events if e["finding_id"] == f["id"]]
    assert [e["action"] for e in mine] == ["undo", "undo", "decision", "decision"]
    assert mine[0]["detail"]["new"] == "open" and mine[1]["detail"]["new"] == "deferred"
    assert again["stats"]["issues_decided"] >= 1
    final = (await client.get(base, headers=h)).json()
    assert final["stats"]["by_decision"]["deferred"] == 0


async def test_undo_needs_an_editor_and_the_right_review(client: Any) -> None:
    h, other = await login(client), await login(client)
    nb, review = await _review(client, h)
    f = review["findings"][0]
    url = f"/v1/notebooks/{nb}/reviews/{review['id']}/findings/{f['id']}"
    await client.patch(url, json={"decision": "deferred"}, headers=h)
    assert (await client.post(f"{url}/undo", headers=other)).status_code in (403, 404)
    nb2, review2 = await _review(client, h)
    foreign = f"/v1/notebooks/{nb2}/reviews/{review2['id']}/findings/{f['id']}/undo"
    assert (await client.post(foreign, headers=h)).status_code == 404
    assert _decision((await client.post(f"{url}/undo", headers=h)).json(), f["id"]) == "open"


async def test_resolving_a_comment_is_logged_and_unverified_is_counted(client: Any) -> None:
    h = await login(client)
    nb, review = await _review(client, h)
    base = f"/v1/notebooks/{nb}/reviews/{review['id']}"
    f = review["findings"][0]
    c = (
        await client.post(
            f"{base}/comments", json={"body": "Проверить", "finding_id": f["id"]}, headers=h
        )
    ).json()
    r = await client.patch(f"{base}/comments/{c['id']}", json={"resolved": True}, headers=h)
    assert r.status_code == 200 and r.json()["resolved"] is True
    events = (await client.get(f"{base}/events", headers=h)).json()["items"]
    assert events[0]["action"] == "comment_resolved" and events[0]["detail"]["new"] is True

    before = (await client.get(base, headers=h)).json()["stats"]["unverified"]
    await client.patch(f"{base}/findings/{f['id']}", json={"decision": "verify"}, headers=h)
    after = (await client.get(base, headers=h)).json()["stats"]["unverified"]
    assert after == before + (0 if f["severity"] == "verify" else 1)
