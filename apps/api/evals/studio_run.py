"""Studio benchmark (#350): hand-labelled fixture contracts in `evals/studio/` against the
deterministic layers of the Contract Intelligence Studio. No model and no database: this
measures the code that decides numbers and structure, which must be exactly right.

* type accuracy            — contract type from `classify`;
* schedule exact           — weekly hours computed from the working-day clause;
* over-limit detection     — the schedule beats the 40 h/week norm found in the fixture law;
* internal contradictions  — reversed contract terms;
* missing provisions       — precision / recall of the provisions reported as absent
                             (only those a norm in the fixture law requires);
* false alarms             — anything flagged on the clean contracts.

    uv run python -m evals.studio_run            # prints JSON, exits 1 below the CI floor

The live-model benchmark (Gemini verdicts, wording quality) is a separate, paid-quota run
and is not part of this file; no number here comes from a model.
"""

from __future__ import annotations

import json
import sys
import uuid
from pathlib import Path
from typing import Any

from app.models import Verdict
from app.services import studio
from app.services.clauses import split_contract
from app.services.contract_intel import classify, missing_topics
from app.services.retrieval import Retrieved

HERE = Path(__file__).parent / "studio"
FLOOR = {
    "type_accuracy": 0.85,
    "schedule_exact": 1.0,
    "over_limit_accuracy": 1.0,
    "internal_recall": 1.0,
    "missing_precision": 0.8,
    "missing_recall": 0.8,
    "false_alarms_on_clean": 0,
}


def law_chunks() -> list[Retrieved]:
    text = (HERE / "law.txt").read_text(encoding="utf-8")
    arts = text.split("Статья ")[1:]
    return [
        Retrieved(
            chunk_id=uuid.uuid4(), score=1.0, path=f"Статья {a.split('.')[0]}", text="Статья " + a
        )
        for a in arts
    ]


def analyse(text: str, law: list[Retrieved]) -> dict[str, Any]:
    kind = classify(text).type
    weekly, over, internal = None, False, False
    for c in split_contract(text):
        r = studio.reason(Verdict.not_covered, c.text, [], None, law)
        for calc in r.calculations:
            if calc["key"] == "weekly_hours":
                weekly = calc["value"]
        over |= r.verdict == Verdict.conflict and r.category == "working_time"
        internal |= r.category == "internal"
    found = [
        t.key for t in missing_topics(kind, text) if studio.find_missing(t, text, law) is not None
    ]
    return {
        "type": kind,
        "weekly": weekly,
        "over_limit": over,
        "internal": internal,
        "missing": found,
    }


def score(rows: list[tuple[dict[str, Any], dict[str, Any]]]) -> dict[str, float]:
    n = len(rows)
    sched = [(exp, got) for exp, got in rows if exp["weekly"] is not None]
    tp = sum(len(set(e["missing"]) & set(g["missing"])) for e, g in rows)
    reported = sum(len(g["missing"]) for _, g in rows)
    truth = sum(len(e["missing"]) for e, _ in rows)
    internal = [(e, g) for e, g in rows if e["internal"]]
    clean = [(e, g) for e, g in rows if not (e["over_limit"] or e["internal"] or e["missing"])]
    return {
        "contracts": n,
        "type_accuracy": sum(e["type"] == g["type"] for e, g in rows) / n,
        "schedule_exact": sum(g["weekly"] == e["weekly"] for e, g in sched) / max(1, len(sched)),
        "over_limit_accuracy": sum(e["over_limit"] == g["over_limit"] for e, g in rows) / n,
        "internal_recall": sum(g["internal"] for _, g in internal) / max(1, len(internal)),
        "missing_precision": tp / max(1, reported),
        "missing_recall": tp / max(1, truth),
        "false_alarms_on_clean": sum(
            int(g["over_limit"]) + int(g["internal"]) + len(g["missing"]) for _, g in clean
        ),
    }


def main() -> int:
    labels = json.loads((HERE / "labels.json").read_text(encoding="utf-8"))["contracts"]
    law = law_chunks()
    rows, details = [], {}
    for name, exp in labels.items():
        got = analyse((HERE / name).read_text(encoding="utf-8"), law)
        rows.append((exp, got))
        wrong = {
            k: {"expected": exp[k], "got": got[k]}
            for k in exp
            if exp[k] != got[k] and k != "missing"
        }
        if set(exp["missing"]) != set(got["missing"]):
            wrong["missing"] = {
                "not_reported": sorted(set(exp["missing"]) - set(got["missing"])),
                "false_reports": sorted(set(got["missing"]) - set(exp["missing"])),
            }
        details[name] = wrong or "ok"
    result = score(rows)
    print(json.dumps({"metrics": result, "per_contract": details}, ensure_ascii=False, indent=2))
    bad = [
        k
        for k, floor in FLOOR.items()
        if (result[k] > floor if k == "false_alarms_on_clean" else result[k] < floor)
    ]
    if bad:
        print(f"below floor: {bad}", file=sys.stderr)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
