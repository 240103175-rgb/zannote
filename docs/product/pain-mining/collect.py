"""Collect 100+ real user complaints about incumbents for pain mining.

Sources (public, no login): App Store customer-review RSS for the PRG/Параграф app (KZ store)
and Google Play reviews (via `google-play-scraper`, run with npx). Telegram chats and 2GIS
reviews are added by hand into reviews_manual.csv (source, date, rating, text, url).

    python collect.py --appstore 910215372 --pages 10
    npx google-play-scraper reviews kz.prg.app --lang ru --country kz --num 300 > play.json   # check the package id
    python tag.py   # -> taxonomy counts in pain-mining/REPORT.md
"""

from __future__ import annotations

import argparse
import csv
import json
import urllib.request
from pathlib import Path

OUT = Path(__file__).with_name("reviews.csv")


def appstore(app_id: str, pages: int) -> list[dict[str, str]]:
    rows = []
    for page in range(1, pages + 1):
        url = f"https://itunes.apple.com/kz/rss/customerreviews/page={page}/id={app_id}/sortby=mostrecent/json"
        with urllib.request.urlopen(url, timeout=20) as r:  # noqa: S310 - fixed public https URL
            entries = json.load(r).get("feed", {}).get("entry", [])
        for e in entries:
            if "im:rating" not in e:
                continue
            rows.append({"source": "appstore", "date": e.get("updated", {}).get("label", ""),
                         "rating": e["im:rating"]["label"], "text": e["content"]["label"],
                         "url": f"https://apps.apple.com/kz/app/id{app_id}"})
    return rows


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--appstore")
    p.add_argument("--pages", type=int, default=10)
    a = p.parse_args()
    rows = appstore(a.appstore, a.pages) if a.appstore else []
    low = [r for r in rows if r["rating"] in {"1", "2", "3"}]
    with OUT.open("a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["source", "date", "rating", "text", "url"])
        if f.tell() == 0:
            w.writeheader()
        w.writerows(low)
    print(f"appended {len(low)} low-rated reviews (of {len(rows)}) to {OUT}")


if __name__ == "__main__":
    main()
