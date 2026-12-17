"""Admin audit log, legal-metadata completeness and system health (#388)."""

from __future__ import annotations

import uuid
from typing import Any

from tests.integration.admin_auth import admin_headers
from tests.integration.test_admin import LAW, login


def law() -> str:
    return LAW + f"Статья 3. Метка\n1. Метка {uuid.uuid4().hex}.\n"


async def test_admin_ops_are_admin_only(client: Any) -> None:
    user = await login(client)
    for path in ("/v1/admin/audit", "/v1/admin/library/completeness", "/v1/admin/health"):
        r = await client.get(path, headers=user)
        assert r.status_code == 403, path
        assert (await client.get(path)).status_code == 401, path
    r = await client.put(
        "/v1/admin/library/labor-code/meta", json={"legal_status": "in_force"}, headers=user
    )
    assert r.status_code == 403


async def test_every_admin_change_is_logged_with_before_and_after(client: Any) -> None:
    admin = await admin_headers(client)
    await client.put(
        "/v1/admin/site/landing", json={"values": {"hero_title": "Журнал"}}, headers=admin
    )
    added = await client.post(
        "/v1/admin/library", json={"title": "Закон о журнале", "text": law()}, headers=admin
    )
    slug = next(i["slug"] for i in added.json()["items"] if i["title"] == "Закон о журнале")
    await client.patch(f"/v1/admin/library/{slug}", json={"hidden": True}, headers=admin)
    meta = await client.put(
        f"/v1/admin/library/{slug}/meta",
        json={"effective_on": "2016-01-01", "legal_status": "in_force"},
        headers=admin,
    )
    assert meta.status_code == 200, meta.text
    log = (await client.get("/v1/admin/audit", headers=admin)).json()["items"]
    mine = [e for e in log if e["target"] in (slug, "landing")]
    actions = [e["action"] for e in mine]
    for a in ("law_meta.update", "library.edit", "library.add", "landing.update"):
        assert a in actions, actions
    m = next(e for e in mine if e["action"] == "law_meta.update")
    assert m["before"] == {"effective_on": None, "legal_status": "unknown"}
    assert m["after"] == {"effective_on": "2016-01-01", "legal_status": "in_force"}
    assert m["actor"] and log[0]["at"] >= log[-1]["at"]
    e = next(e for e in mine if e["action"] == "library.edit")
    assert e["before"] == {"hidden": False} and e["after"] == {"hidden": True}


async def test_completeness_names_the_empty_official_fields(client: Any) -> None:
    admin = await admin_headers(client)
    added = await client.post(
        "/v1/admin/library", json={"title": "Закон о полноте", "text": law()}, headers=admin
    )
    slug = next(i["slug"] for i in added.json()["items"] if i["title"] == "Закон о полноте")
    rows = (await client.get("/v1/admin/library/completeness", headers=admin)).json()["items"]
    row = next(r for r in rows if r["slug"] == slug)
    assert row["loaded"] and row["fragments"] >= 1
    assert set(row["missing"]) == {
        "official_ref",
        "adopted_on",
        "published_on",
        "effective_on",
        "last_amended_on",
        "meta_source_url",
        "meta_provenance",
        "legal_status",
    }
    await client.put(
        f"/v1/admin/library/{slug}/meta",
        json={"official_ref": "Закон РК № 1", "legal_status": "in_force"},
        headers=admin,
    )
    rows = (await client.get("/v1/admin/library/completeness", headers=admin)).json()["items"]
    row = next(r for r in rows if r["slug"] == slug)
    assert "official_ref" not in row["missing"] and "legal_status" not in row["missing"]
    assert "repealed_on" not in row["missing"]  # a law in force has no repeal date
    assert row["checked_at"]
    await client.put(
        f"/v1/admin/library/{slug}/meta", json={"legal_status": "repealed"}, headers=admin
    )
    rows = (await client.get("/v1/admin/library/completeness", headers=admin)).json()["items"]
    assert "repealed_on" in next(r for r in rows if r["slug"] == slug)["missing"]


async def test_health_reports_measured_values_only(client: Any) -> None:
    admin = await admin_headers(client)
    h = (await client.get("/v1/admin/health", headers=admin)).json()
    assert h["database"]["ok"] is True and h["database"]["ms"] >= 0 and h["database"]["bytes"] > 0
    assert h["redis"]["ok"] is True
    assert "cloudflare_worker_errors" in h["not_measured"]
    assert set(h["tokens_24h"]) == {"prompt", "completion"}
