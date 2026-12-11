"""Tag complaints into a pain taxonomy with Gemini (structured output), then count.
Every tag is stored next to the review text so a human can audit a 20 % sample.

    GEMINI_API_KEY=... python tag.py
"""

from __future__ import annotations

import csv
import json
import os
import urllib.request
from collections import Counter
from pathlib import Path

HERE = Path(__file__).parent
TAXONOMY = ["search_hard_to_find", "outdated_redaction", "price_too_high", "ui_slow_or_old",
            "no_answer_just_documents", "ai_answer_wrong", "mobile_app_bugs", "login_subscription_issues",
            "no_kazakh_language", "support_slow", "other"]
PROMPT = ("Classify this user review of a Kazakhstan legal-information product into 1-3 tags from: "
          f"{TAXONOMY}. Return JSON {{\"tags\": [...], \"quote\": \"<=15 words from the review\"}}.\n\nReview: ")


def tag(text: str) -> dict:
    body = {"contents": [{"parts": [{"text": PROMPT + text}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0}}
    req = urllib.request.Request(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
        data=json.dumps(body).encode(), headers={"Content-Type": "application/json",
                                                 "x-goog-api-key": os.environ["GEMINI_API_KEY"]})
    with urllib.request.urlopen(req, timeout=30) as r:  # noqa: S310 - fixed https endpoint
        return json.loads(json.load(r)["candidates"][0]["content"]["parts"][0]["text"])


def main() -> None:
    rows = list(csv.DictReader((HERE / "reviews.csv").open(encoding="utf-8")))
    manual = HERE / "reviews_manual.csv"
    if manual.exists():
        rows += list(csv.DictReader(manual.open(encoding="utf-8")))
    counts: Counter[str] = Counter()
    tagged = []
    for r in rows:
        t = tag(r["text"])
        counts.update(t.get("tags", []))
        tagged.append({**r, "tags": ";".join(t.get("tags", [])), "quote": t.get("quote", "")})
    with (HERE / "reviews_tagged.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(tagged[0].keys()))
        w.writeheader()
        w.writerows(tagged)
    lines = [f"# Pain mining report ({len(rows)} complaints)", "", "| Pain | Count | Share |", "|---|---|---|"]
    lines += [f"| {k} | {v} | {v / len(rows):.0%} |" for k, v in counts.most_common()]
    (HERE / "REPORT.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
