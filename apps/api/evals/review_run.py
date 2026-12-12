"""Contract-review evals: labelled clauses in `evals/contracts/` are checked against the
fixture Labour Code, and we measure what matters to a user reviewing a contract:

* conflict recall        — of the clauses that really break the law, how many were flagged;
* false conflicts        — clauses flagged as violations that are actually fine (must be 0);
* conflict citation acc. — a flagged violation cites the right article;
* hallucinated articles  — article numbers in explanations that do not exist in the sources.

Labels are tagged `numeric` (hour/day/month limits) or `semantic` (needs real legal reading).
The offline fake judge only understands numeric limits, so CI gates on numeric recall; the
`--live` run (Gemini) reports the full numbers used in the benchmark and the presentation.

    uv run python -m evals.review_run            # CI, fake judge
    uv run python -m evals.review_run --live     # Gemini, needs ZN_GEMINI_API_KEY
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
import uuid
from pathlib import Path
from typing import Any

HERE = Path(__file__).parent


def score(
    labels: list[dict[str, Any]], findings: dict[tuple[str, str], dict[str, Any]]
) -> dict[str, float]:
    def pred(lab: dict[str, Any]) -> dict[str, Any]:
        return findings.get(
            (lab["contract"], lab["clause"]), {"verdict": "missing", "explanation": []}
        )

    conflicts = [lab for lab in labels if lab["expect"] == "conflict"]
    numeric = [lab for lab in conflicts if lab["kind"] == "numeric"]
    hits = [lab for lab in conflicts if pred(lab)["verdict"] == "conflict"]
    cited_ok = [
        lab
        for lab in hits
        if any(
            lab["article"] in c["path"] for s in pred(lab)["explanation"] for c in s["citations"]
        )
    ]
    false_conflicts = [
        lab for lab in labels if lab["expect"] != "conflict" and pred(lab)["verdict"] == "conflict"
    ]
    agree = [lab for lab in labels if pred(lab)["verdict"] == lab["expect"]]
    return {
        "conflict_recall": len(hits) / max(1, len(conflicts)),
        "numeric_conflict_recall": sum(pred(lab)["verdict"] == "conflict" for lab in numeric)
        / max(1, len(numeric)),
        "false_conflicts": len(false_conflicts),
        "conflict_citation_accuracy": len(cited_ok) / max(1, len(hits)),
        "verdict_agreement": len(agree) / len(labels),
    }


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
    labels = [
        json.loads(line)
        for line in (HERE / "contracts" / "labels.jsonl").read_text(encoding="utf-8").splitlines()
        if line
    ]
    corpus = (HERE / "corpus" / "labor_fixture.txt").read_text(encoding="utf-8")
    known = {x for m in ARTICLE_MENTION.findall(corpus) for x in m if x}
    findings: dict[tuple[str, str], dict[str, Any]] = {}
    hallucinated = 0
    seconds: list[float] = []
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://eval", timeout=600
    ) as c:
        tok = (
            await c.post("/v1/auth/dev-login", json={"email": f"rev-{uuid.uuid4().hex[:6]}@zn.kz"})
        ).json()["token"]
        h = {"Authorization": f"Bearer {tok}"}
        for contract in sorted({lab["contract"] for lab in labels}):
            nb = (await c.post("/v1/notebooks", json={"title": contract}, headers=h)).json()["id"]
            await c.post(
                f"/v1/notebooks/{nb}/sources/text",
                json={"title": "ТК (фикстура)", "text": corpus},
                headers=h,
            )
            text = (HERE / "contracts" / contract).read_text(encoding="utf-8")
            src = (
                await c.post(
                    f"/v1/notebooks/{nb}/sources/text",
                    json={"title": contract, "text": text},
                    headers=h,
                )
            ).json()
            started = time.perf_counter()
            r = await c.post(
                f"/v1/notebooks/{nb}/reviews", json={"source_id": src["id"]}, headers=h
            )
            review = r.json()
            seconds.append(time.perf_counter() - started)
            for f in review["findings"]:
                findings[(contract, f["path"].split(" > ")[-1])] = f
                for s in f["explanation"]:
                    hallucinated += len(
                        {x for m in ARTICLE_MENTION.findall(s["text"]) for x in m if x} - known
                    )
    await app.state.redis.aclose()
    return {
        **score(labels, findings),
        "hallucinated_article_numbers": hallucinated,
        "review_seconds_max": round(max(seconds), 2),
    }


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--live", action="store_true")
    p.add_argument("--min-numeric-recall", type=float, default=1.0)
    p.add_argument("--min-citation-accuracy", type=float, default=1.0)
    a = p.parse_args()
    m = asyncio.run(evaluate(a.live))
    print(json.dumps(m, indent=2, ensure_ascii=False))
    gates = [
        m["numeric_conflict_recall"] >= a.min_numeric_recall,
        m["conflict_citation_accuracy"] >= a.min_citation_accuracy,
        m["false_conflicts"] == 0,
        m["hallucinated_article_numbers"] == 0,
    ]
    print("REVIEW EVALS:", "PASS" if all(gates) else "FAIL")
    return 0 if all(gates) else 1


if __name__ == "__main__":
    sys.exit(main())
