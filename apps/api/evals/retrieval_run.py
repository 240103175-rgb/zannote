"""Full-text retrieval eval on a whole law: does the right article reach the model when the
embedding quota is out (no vectors at all, #286)?

Loads the Labour Code exactly as the site stores it (public library endpoint, or a saved copy)
into a throwaway notebook with NULL embeddings and runs `hybrid_search` like the contract review.

    uv run python -m evals.retrieval_run --min-hit 0.9
    uv run python -m evals.retrieval_run --file labor-code.json --show-titles
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import sys
import uuid
from pathlib import Path
from typing import Any

HERE = Path(__file__).parent
LAW_URL = "https://api.zannote.kz/v1/library/labor-code/text"
TOP_K = 10  # what the contract review hands to the model (settings.review_top_k)


def load_law(url: str, file: str | None) -> list[dict[str, Any]]:
    if file:
        data = json.loads(Path(file).read_text(encoding="utf-8"))
    else:
        import httpx

        r = httpx.get(url, timeout=60)
        r.raise_for_status()
        data = r.json()
    items: list[dict[str, Any]] = data["items"] if "items" in data else data["chunks"]
    return items


def article(path: str) -> str | None:
    m = re.search(r"Статья ([\d-]+)", path)
    return m.group(1) if m else None


async def evaluate(items: list[dict[str, Any]], show_titles: bool) -> float:
    os.environ.setdefault("ZN_ENV", "test")
    os.environ.setdefault(
        "ZN_DATABASE_URL", "postgresql+asyncpg://zannote:zannote@localhost:5432/zannote_test"
    )
    from app.core.config import get_settings
    from app.db import get_sessionmaker
    from app.models import AppUser, Chunk, Notebook, Source, SourceKind, SourceStatus
    from app.services.retrieval import hybrid_search

    cases = [
        json.loads(line)
        for line in (HERE / "retrieval_golden.jsonl").read_text(encoding="utf-8").splitlines()
        if line
    ]
    if show_titles:
        for n in sorted({a for c in cases for a in c["articles"]}, key=int):
            head = next(
                (i["text"] for i in items if i["text"].startswith(f"Статья {n}.")), "NOT FOUND"
            )
            print(f"  title {head[:110]!r}")
    hits = 0
    async with get_sessionmaker()() as s:
        user = AppUser(email=f"eval-{uuid.uuid4().hex}@test.kz", display_name="eval")
        s.add(user)
        await s.flush()
        nb = Notebook(owner_id=user.id, title="eval")
        s.add(nb)
        await s.flush()
        src = Source(
            notebook_id=nb.id,
            kind=SourceKind.text,
            title="Трудовой кодекс РК",
            content_sha256=uuid.uuid4().hex,
            status=SourceStatus.ready,
        )
        s.add(src)
        await s.flush()
        s.add_all(
            Chunk(
                source_id=src.id,
                notebook_id=nb.id,
                ord=k,
                path=i["path"],
                text=i["text"],
                char_start=k,
                char_end=k + 1,
            )
            for k, i in enumerate(items)
        )
        await s.flush()
        for c in cases:
            found = await hybrid_search(
                s,
                nb.id,
                c["query"],
                None,
                candidates=get_settings().retrieval_candidates,
                top_k=TOP_K,
            )
            arts = [article(f.path) for f in found]
            rank = next((k + 1 for k, a in enumerate(arts) if a in c["articles"]), None)
            hits += rank is not None
            want = "/".join(c["articles"])
            print(f"  {'ok  ' if rank else 'MISS'} rank={rank or '-'} want={want} | {c['query']}")
            if rank is None:
                print(f"       got {arts}")
        await s.rollback()  # leave nothing behind
    rate = hits / len(cases)
    print(f"hit@{TOP_K} without vectors: {hits}/{len(cases)} = {rate:.0%} ({len(items)} chunks)")
    return rate


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--url", default=LAW_URL)
    p.add_argument("--file")
    p.add_argument("--min-hit", type=float, default=0.0)
    p.add_argument("--show-titles", action="store_true")
    a = p.parse_args()
    rate = asyncio.run(evaluate(load_law(a.url, a.file), a.show_titles))
    sys.exit(0 if rate >= a.min_hit else 1)


if __name__ == "__main__":
    main()
