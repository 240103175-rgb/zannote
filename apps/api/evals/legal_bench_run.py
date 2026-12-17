"""Legal accuracy benchmark: 32 made-up contracts in `evals/legal_bench/`, hand labels in
`labels.json` (written before any model run, NOT reviewed by a lawyer).

Two parts:

* offline (no model, no network): contract type and missing mandatory provisions — the code
  that decides them is deterministic, so it is measured on every contract;
* live (``--live``): every contract is reviewed on the deployed site with the real Gemini, in
  quick mode, through the public API with throwaway accounts (deleted at the end). Each citation
  is re-read through ``/chunks/{id}/context`` and judged on three levels: it exists (resolves
  to a stored law fragment), it is relevant (the labelled article), it is accurate (the cited
  fragment's own text says what the conclusion needs — the label's ``support`` pattern).

Gemini budget: a contract costs 2 embedding calls (indexing + review) plus at most one model
call per clause that quick mode judges. Before each contract the run adds its upper bound to the
calls already spent; a contract that could cross ``--budget`` is not run and is reported so.

    uv run python -m evals.legal_bench_run                     # offline part only
    uv run python -m evals.legal_bench_run --live --budget 100 --out result.json
"""

from __future__ import annotations

import argparse
import json
import os
import re
import secrets
import sys
import time
from pathlib import Path
from typing import Any

import httpx

from app.services.clauses import split_contract
from app.services.contract_intel import classify, is_risky, missing_topics

HERE = Path(__file__).parent / "legal_bench"
API = "https://api.zannote.kz"
PER_ACCOUNT = 3  # the free plan: 3 notebooks and 3 reviews a month


def load() -> tuple[dict[str, str], dict[str, Any]]:
    labels = json.loads((HERE / "labels.json").read_text(encoding="utf-8"))["contracts"]
    texts = {p.stem: p.read_text(encoding="utf-8") for p in sorted(HERE.glob("*.txt"))}
    return texts, labels


def upper_bound(text: str) -> int:
    return 2 + sum(1 for c in split_contract(text) if is_risky(c.text))


# ---- offline -------------------------------------------------------------------------------


def offline(texts: dict[str, str], labels: dict[str, Any]) -> dict[str, Any]:
    type_ok = sum(
        classify(t).type == labels[k]["type"] for k, t in texts.items() if labels[k]["type"]
    )
    typed = sum(1 for k in texts if labels[k]["type"])
    tp = fp = fn = 0
    for k, t in texts.items():
        if "missing" not in labels[k]:
            continue
        got = {x.key for x in missing_topics("employment", t)}
        want = set(labels[k]["missing"])
        tp, fp, fn = tp + len(got & want), fp + len(got - want), fn + len(want - got)
    return {
        "type_accuracy": round(type_ok / typed, 3),
        "types_checked": typed,
        "missing_precision": round(tp / (tp + fp), 3) if tp + fp else None,
        "missing_recall": round(tp / (tp + fn), 3) if tp + fn else None,
        "missing_tp_fp_fn": [tp, fp, fn],
    }


# ---- live ----------------------------------------------------------------------------------


class Client:
    def __init__(self, api: str) -> None:
        self.h = httpx.Client(base_url=api, timeout=90)
        self.email = f"smoke-{int(time.time())}-{secrets.token_hex(3)}-lb@zannote.kz"
        pw = "Bench-" + secrets.token_urlsafe(12)
        r = self.h.post(
            "/v1/auth/register",
            json={"email": self.email, "password": pw, "display_name": "Legal benchmark"},
        )
        r.raise_for_status()
        self.h.headers["Authorization"] = f"Bearer {r.json()['token']}"

    def j(self, method: str, path: str, **kw: Any) -> Any:
        r = self.h.request(method, path, **kw)
        r.raise_for_status()
        return r.json() if r.content else None

    def close(self) -> int:
        r = self.h.post("/v1/me/delete", json={"confirm_email": self.email})
        return r.status_code


def _add_laws(c: Client, nb: str, laws: list[str]) -> None:
    for slug in laws:
        r = c.h.post(f"/v1/notebooks/{nb}/sources/library", json={"slug": slug})
        local = os.environ.get("LOCAL_LAW_DIR")  # local stack only: no synced library there
        if r.status_code == 409 and local:
            law = (Path(local) / f"{slug}.txt").read_text(encoding="utf-8")
            c.j("POST", f"/v1/notebooks/{nb}/sources/text", json={"title": slug, "text": law})
        else:
            r.raise_for_status()


def _poll(c: Client, path: str, done: Any, tries: int) -> Any:
    out: Any = None
    for _ in range(tries):
        out = c.j("GET", path)
        if done(out):
            break
        time.sleep(2)
    return out


def _resolve_citations(c: Client, nb: str, d: dict[str, Any]) -> None:
    """Re-read every citation through the context endpoint: does it exist, what does it say."""
    cits = [cit for f in d.get("findings", []) for s in f["explanation"] for cit in s["citations"]]
    for cit in cits:
        r = c.h.get(f"/v1/notebooks/{nb}/chunks/{cit['chunk_id']}/context")
        cit["_context_status"] = r.status_code
        if r.status_code == 200:
            ctx = r.json()
            cited = [x["text"] for x in ctx["fragments"] if x.get("cited")]
            cit["_cited_text"] = " ".join(cited) or cit["snippet"]
            cit["_article"] = ctx.get("article")


def review_one(c: Client, key: str, text: str, laws: list[str]) -> dict[str, Any]:
    nb = c.j("POST", "/v1/notebooks", json={"title": f"Bench {key}"})["id"]
    _add_laws(c, nb, laws)
    src = c.j("POST", f"/v1/notebooks/{nb}/sources/text", json={"title": key, "text": text})["id"]

    def ready(items: Any) -> bool:
        st = next(s["status"] for s in items["items"] if s["id"] == src)
        return st in ("ready", "failed")

    _poll(c, f"/v1/notebooks/{nb}/sources", ready, 60)
    t0 = time.perf_counter()
    rid = c.j("POST", f"/v1/notebooks/{nb}/reviews", json={"source_id": src, "mode": "quick"})["id"]
    d: dict[str, Any] = _poll(
        c, f"/v1/notebooks/{nb}/reviews/{rid}", lambda x: x["status"] in ("done", "failed"), 120
    )
    d["_seconds"] = round(time.perf_counter() - t0, 1)
    _resolve_citations(c, nb, d)
    return d


def model_calls(d: dict[str, Any]) -> int:
    """Model calls a review made: clauses the model answered, plus every attempt on a clause it
    never answered (the first try and the retry rounds). Skipped clauses and clauses with no
    relevant norm never reach the model."""
    n = 0
    for f in d.get("findings", []):
        if f["kind"] != "clause" or f.get("category") == "skipped":
            continue
        if f["verdict"] == "unchecked":
            n += 3
        elif f["verdict"] in ("conflict", "compliant") or f["explanation"]:
            n += 1
    return n


def live(
    texts: dict[str, str],
    labels: dict[str, Any],
    api: str,
    budget: int,
    save: Any = lambda _raw: None,
) -> dict[str, Any]:
    order = sorted(texts, key=lambda k: ("eco".index(k[0]), k))
    results: dict[str, Any] = {}
    spent = 0
    skipped: list[str] = []
    batch: list[str] = []
    todo: list[list[str]] = []
    for k in order:
        batch.append(k)
        if len(batch) == PER_ACCOUNT:
            todo.append(batch)
            batch = []
    if batch:
        todo.append(batch)
    for group in todo:
        c = Client(api)
        try:
            for k in group:
                if spent + upper_bound(texts[k]) > budget:
                    skipped.append(k)
                    continue
                try:
                    d = review_one(c, k, texts[k], labels[k]["laws"])
                except (httpx.HTTPError, StopIteration, KeyError) as exc:
                    spent += upper_bound(texts[k])  # unknown: count the worst case
                    req = getattr(exc, "request", None)
                    resp = getattr(exc, "response", None)
                    where = req.url.path.split("/")[-1] if req is not None else "-"
                    code = getattr(resp, "status_code", "")
                    print(f"{k}: error {type(exc).__name__} {where} {code}")
                    continue
                judged = model_calls(d)
                spent += 2 + judged
                d["_model_calls"] = judged
                results[k] = d
                save({"results": results, "skipped": skipped, "calls_estimate": spent})
                print(f"{k}: {d['status']} in {d['_seconds']} s, judged={judged}, spent={spent}")
        finally:
            print("account deleted:", c.close())
    return {"results": results, "skipped": skipped, "calls_estimate": spent}


# ---- scoring -------------------------------------------------------------------------------


def _art(path_or_text: str, article: str) -> bool:
    return re.search(re.escape(article) + r"(?!\d|-\d)", path_or_text or "") is not None


def _finding(d: dict[str, Any], clause: str) -> dict[str, Any] | None:
    return next(
        (f for f in d.get("findings", []) if f["kind"] == "clause" and f["path"].endswith(clause)),
        None,
    )


def _citations(f: dict[str, Any]) -> list[dict[str, Any]]:
    return [cit for s in f["explanation"] for cit in s["citations"]]


def score(labels: dict[str, Any], run: dict[str, Any]) -> dict[str, Any]:  # noqa: C901
    res = run["results"]
    m = {
        k: 0
        for k in (
            "tp",
            "fp",
            "fn",
            "tn",
            "cit",
            "cit_exist",
            "cit_rel",
            "cit_acc",
            "fix_n",
            "fix_ok",
            "flag_n",
            "flag_ok",
            "nonorm_cited",
            "nonorm_n",
            "weekly_n",
            "weekly_ok",
            "ambiguous",
        )
    }
    rows: list[dict[str, Any]] = []
    for k, d in res.items():
        for clause, lab in labels[k]["clauses"].items():
            f = _finding(d, clause)
            v = f["verdict"] if f else "absent"
            row = {
                "contract": k,
                "clause": clause,
                "expect": lab["expect"],
                "verdict": v,
                "category": f.get("category") if f else None,
            }
            exp = lab["expect"]
            if exp == "ambiguous":
                m["ambiguous"] += 1
            elif exp == "flag":
                m["flag_n"] += 1
                m["flag_ok"] += bool(f and (v in ("conflict", "unchecked") or f.get("needs_info")))
            elif exp == "conflict":
                m["tp" if v == "conflict" else "fn"] += 1
            else:
                m["fp" if v == "conflict" else "tn"] += 1
            if f and exp == "no_norm":
                m["nonorm_n"] += 1
                m["nonorm_cited"] += bool(_citations(f)) and v == "conflict"
            arts = lab.get("article")
            arts = [arts] if isinstance(arts, str) else (arts or [])
            if f and arts and v in ("conflict", "compliant"):
                for cit in _citations(f):
                    m["cit"] += 1
                    ok = cit.get("_context_status") == 200
                    m["cit_exist"] += ok
                    rel = ok and any(_art(cit["path"], a) for a in arts)
                    m["cit_rel"] += rel
                    acc = rel and re.search(lab["support"], cit.get("_cited_text", ""), re.I)
                    m["cit_acc"] += bool(acc)
                    row.setdefault("citations", []).append(
                        {"path": cit["path"], "exists": ok, "relevant": rel, "accurate": bool(acc)}
                    )
            if f and exp == "conflict" and v == "conflict" and lab.get("fix"):
                m["fix_n"] += 1
                good = bool(f.get("suggestion")) and re.search(lab["fix"], f["suggestion"], re.I)
                m["fix_ok"] += bool(good)
                row["fix_ok"] = bool(good)
            if lab.get("weekly") is not None and f:
                m["weekly_n"] += 1
                vals = [c["value"] for c in f.get("calculations", [])]
                m["weekly_ok"] += lab["weekly"] in vals
                row["calculations"] = [c["expr"] for c in f.get("calculations", [])]
            rows.append(row)

    def ratio(a: int, b: int) -> float | None:
        return round(a / b, 3) if b else None

    secs = sorted(d["_seconds"] for d in res.values())
    done = sum(d["status"] == "done" for d in res.values())
    unchecked = sum(d.get("unchecked", 0) for d in res.values())
    types = sum(d.get("contract_type") == labels[k]["type"] for k, d in res.items())
    return {
        "contracts_run": len(res),
        "contracts_not_run": run["skipped"],
        "model_calls_estimate": run["calls_estimate"],
        "violation_recall": ratio(m["tp"], m["tp"] + m["fn"]),
        "violation_precision": ratio(m["tp"], m["tp"] + m["fp"]),
        "true_positives": m["tp"],
        "false_positives": m["fp"],
        "missed_violations": m["fn"],
        "true_negatives": m["tn"],
        "ambiguous_not_scored": m["ambiguous"],
        "inconsistencies_caught": f"{m['flag_ok']}/{m['flag_n']}",
        "citations_checked": m["cit"],
        "citation_existence": ratio(m["cit_exist"], m["cit"]),
        "citation_relevance": ratio(m["cit_rel"], m["cit"]),
        "citation_accuracy": ratio(m["cit_acc"], m["cit"]),
        "no_norm_clauses_flagged_with_a_citation": f"{m['nonorm_cited']}/{m['nonorm_n']}",
        "weekly_hours_exact": f"{m['weekly_ok']}/{m['weekly_n']}",
        "fix_matches_the_norm": f"{m['fix_ok']}/{m['fix_n']}",
        "reviews_done": f"{done}/{len(res)}",
        "clauses_left_unchecked": unchecked,
        "type_accuracy_live": ratio(types, len(res)),
        "seconds_median": secs[len(secs) // 2] if secs else None,
        "seconds_max": secs[-1] if secs else None,
        "rows": rows,
    }


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--live", action="store_true")
    p.add_argument("--budget", type=int, default=100)
    p.add_argument("--api", default=API)
    p.add_argument("--out", default="")
    p.add_argument("--rescore", default="", help="score a saved raw run instead of running")
    a = p.parse_args()
    texts, labels = load()
    report: dict[str, Any] = {"offline": offline(texts, labels)}
    raw: dict[str, Any] | None = None
    if a.rescore:
        raw = json.loads(Path(a.rescore).read_text(encoding="utf-8"))
    elif a.live:
        raw_path = Path(a.out or "legal_bench").with_suffix(".raw.json")
        raw = live(
            texts,
            labels,
            a.api,
            a.budget,
            lambda r: raw_path.write_text(json.dumps(r, ensure_ascii=False), encoding="utf-8"),
        )
    if raw is not None:
        report["live"] = score(labels, raw)
    text = json.dumps(report, ensure_ascii=False, indent=1)
    if a.out:
        Path(a.out).write_text(text, encoding="utf-8")
    print(
        json.dumps(
            {k: v for k, v in report.get("live", {}).items() if k != "rows"} or report,
            ensure_ascii=False,
            indent=1,
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
