"""Deterministic RAG evals: retrieval hit@k, citation accuracy, grounding, refusal, hallucinated
article numbers, latency. Runs in CI with the fake LLM (gates retrieval/validator changes) and
with `--live` against Gemini before promoting prompt/model changes.

    uv run python -m evals.run --min-grounding 0.95 --min-citation-accuracy 0.9
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import statistics
import sys
import uuid
from pathlib import Path

HERE = Path(__file__).parent


async def evaluate(live: bool) -> dict[str, float]:
    os.environ.setdefault("ZN_ENV", "test")
    os.environ.setdefault(
        "ZN_DATABASE_URL", "postgresql+asyncpg://zannote:zannote@localhost:5432/zannote_test"
    )
    os.environ.setdefault("ZN_REDIS_URL", "redis://localhost:6379/14")
    os.environ["ZN_LLM_MODE"] = "gemini" if live else "fake"
    os.environ.setdefault("ZN_RATE_LIMIT_PER_MINUTE", "1000")
    os.environ.setdefault("ZN_LOG_LEVEL", "WARNING")
    import logging

    logging.getLogger("httpx").setLevel(logging.WARNING)
    import httpx
    from redis.asyncio import Redis

    from app.main import app
    from app.services.answering import ARTICLE_MENTION

    app.state.redis = Redis.from_url(os.environ["ZN_REDIS_URL"])
    golden = [
        json.loads(line)
        for line in (HERE / "golden.jsonl").read_text(encoding="utf-8").splitlines()
        if line
    ]
    corpus = (HERE / "corpus" / "labor_fixture.txt").read_text(encoding="utf-8")
    res = {
        "answerable": 0,
        "hit": 0,
        "cited_ok": 0,
        "sentences": 0,
        "grounded": 0,
        "unanswerable": 0,
        "refused_ok": 0,
        "false_refusals": 0,
        "hallucinated_articles": 0,
    }
    lat: list[int] = []
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://eval"
    ) as c:
        tok = (
            await c.post("/v1/auth/dev-login", json={"email": f"eval-{uuid.uuid4().hex[:6]}@zn.kz"})
        ).json()["token"]
        h = {"Authorization": f"Bearer {tok}"}
        nb = (await c.post("/v1/notebooks", json={"title": "eval"}, headers=h)).json()["id"]
        await c.post(
            f"/v1/notebooks/{nb}/sources/text",
            json={"title": "ТК (фикстура)", "text": corpus},
            headers=h,
        )
        known = {m for m in ARTICLE_MENTION.findall(corpus) for m in m if m}
        for g in golden:
            a = (
                await c.post(f"/v1/notebooks/{nb}/questions", json={"text": g["q"]}, headers=h)
            ).json()
            lat.append(a["latency_ms"])
            paths = [ci["path"] for s in a["sentences"] for ci in s["citations"]]
            for s in a["sentences"]:
                res["sentences"] += 1
                res["grounded"] += bool(s["citations"])
                res["hallucinated_articles"] += len(
                    {x for m in ARTICLE_MENTION.findall(s["text"]) for x in m if x} - known
                )
            if g["expect"] is None:
                res["unanswerable"] += 1
                res["refused_ok"] += a["status"] == "insufficient_context"
            else:
                res["answerable"] += 1
                res["false_refusals"] += a["status"] != "ok"
                res["hit"] += any(g["expect"] in p for p in paths)
                res["cited_ok"] += bool(paths) and g["expect"] in paths[0]
    await app.state.redis.aclose()
    return {
        "retrieval_hit_rate": res["hit"] / res["answerable"],
        "citation_accuracy": res["cited_ok"] / res["answerable"],
        "grounding_rate": res["grounded"] / max(1, res["sentences"]),
        "refusal_accuracy": res["refused_ok"] / res["unanswerable"],
        "false_refusal_rate": res["false_refusals"] / res["answerable"],
        "hallucinated_article_numbers": res["hallucinated_articles"],
        "latency_p95_ms": statistics.quantiles(lat, n=20)[-1] if len(lat) > 1 else lat[0],
    }


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--live", action="store_true")
    p.add_argument("--min-grounding", type=float, default=0.95)
    p.add_argument("--min-citation-accuracy", type=float, default=0.9)
    p.add_argument("--min-refusal-accuracy", type=float, default=0.75)
    a = p.parse_args()
    m = asyncio.run(evaluate(a.live))
    print(json.dumps(m, indent=2))
    gates = [
        m["grounding_rate"] >= a.min_grounding,
        m["citation_accuracy"] >= a.min_citation_accuracy,
        m["refusal_accuracy"] >= a.min_refusal_accuracy,
        m["hallucinated_article_numbers"] == 0,
    ]
    print("EVALS:", "PASS" if all(gates) else "FAIL")
    return 0 if all(gates) else 1


if __name__ == "__main__":
    sys.exit(main())
