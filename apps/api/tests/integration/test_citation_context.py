"""#364: a citation opens its whole article, with the cited fragment marked, privately."""

from __future__ import annotations

import uuid
from typing import Any

import pytest

from tests.integration.test_reviews import login
from tests.integration.test_studio import by_path, make

pytestmark = pytest.mark.integration


async def test_citation_opens_its_article_with_provenance(client: Any) -> None:
    h = await login(client)
    nb, review = await make(client, h, perspective="employee")
    hours = by_path(review, "п. 2.1")
    cite = next(c for s in hours["explanation"] for c in s["citations"])
    r = await client.get(f"/v1/notebooks/{nb}/chunks/{cite['chunk_id']}/context", headers=h)
    assert r.status_code == 200, r.text
    ctx = r.json()
    assert "Статья 68" in ctx["article"] and cite["path"].startswith(ctx["article"])
    cited = [f for f in ctx["fragments"] if f["cited"]]
    assert len(cited) == 1 and cited[0]["id"] == cite["chunk_id"]
    assert all(f["path"].startswith(ctx["article"]) for f in ctx["fragments"])
    assert "40 часов" in " ".join(f["text"] for f in ctx["fragments"])
    # a pasted text is not a library law: no invented legal metadata
    assert ctx["law"] is None and ctx["source_title"] == "Трудовой кодекс РК"
    assert ctx["added_at"]

    other = await login(client)
    url = f"/v1/notebooks/{nb}/chunks/{cite['chunk_id']}/context"
    assert (await client.get(url, headers=other)).status_code in (403, 404)
    missing = f"/v1/notebooks/{nb}/chunks/{uuid.uuid4()}/context"
    assert (await client.get(missing, headers=h)).status_code == 404
