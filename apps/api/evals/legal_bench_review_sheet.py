"""Build the expert review sheet for the legal benchmark (#416). Offline: no model, no network.

One row per labelled clause: the clause text, the AI-written expected answer, what the system
said in the stored live run, and empty columns for an independent lawyer. Run:

    uv run python -m evals.legal_bench_review_sheet
"""

from __future__ import annotations

import csv
import json
import re
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
BENCH = Path(__file__).parent / "legal_bench"
RESULTS = ROOT / "docs/qa/legal-bench/results-2026-12-17.json"
OUT = ROOT / "docs/qa/legal-bench/EXPERT_REVIEW.csv"
COLUMNS = [
    "contract",
    "clause",
    "clause_text",
    "laws_in_notebook",
    "ai_label_expect",
    "ai_label_article",
    "system_verdict",
    "system_citations",
    "citation_matches_label",
    "expert_agrees_with_label (yes/no)",
    "expert_correct_answer",
    "expert_correct_article",
    "expert_comment",
]


def clause_text(contract: str, clause: str) -> str:
    """The line of the contract that starts with the clause number ("п. 2.1" -> "2.1.")."""
    num = clause.replace("п.", "").strip()
    text = (BENCH / f"{contract}.txt").read_text(encoding="utf-8")
    for line in text.splitlines():
        if re.match(rf"^{re.escape(num)}\.?\s", line.strip()):
            return line.strip()
    return ""


def live_rows() -> dict[tuple[str, str], dict[str, Any]]:
    data = json.loads(RESULTS.read_text(encoding="utf-8"))
    return {(r["contract"], r["clause"]): r for r in data["live"]["rows"]}


def build() -> list[dict[str, str]]:
    labels = json.loads((BENCH / "labels.json").read_text(encoding="utf-8"))
    live = live_rows()
    out: list[dict[str, str]] = []
    for contract, spec in sorted(labels["contracts"].items()):
        for clause, lab in spec.get("clauses", {}).items():
            r = live.get((contract, clause), {})
            cites = r.get("citations") or []
            out.append(
                {
                    "contract": contract,
                    "clause": clause,
                    "clause_text": clause_text(contract, clause),
                    "laws_in_notebook": ", ".join(spec.get("laws", [])) or "—",
                    "ai_label_expect": lab.get("expect", ""),
                    "ai_label_article": lab.get("article", ""),
                    "system_verdict": str(r.get("verdict", "not run")),
                    "system_citations": "; ".join(str(c.get("path", "")) for c in cites),
                    "citation_matches_label": "; ".join(
                        "yes" if c.get("accurate") else "no" for c in cites
                    ),
                }
                | {c: "" for c in COLUMNS[9:]}
            )
    return out


def main() -> None:
    rows = build()
    with OUT.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COLUMNS)
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} clauses -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
