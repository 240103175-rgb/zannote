"""Turn a distributed (k6-operator) run into a results/<tier>-<ts>.json that report.py can read.

Distributed runners stream metrics to Prometheus (`--out experimental-prometheus-rw`, tagged
testid=<tier>) instead of writing a local k6 summary, so this script reads them back for the
run's window and writes them in the same shape as k6's handleSummary output.

    python prom_summary.py 25k --start 2026-12-16T10:00:00Z --end 2026-12-16T10:13:00Z

PROM_URL defaults to http://localhost:9090
(kubectl -n observability port-forward svc/kube-prometheus-stack-prometheus 9090).

Percentiles: remote write exports p50/p95/p99 per flush interval; the summary uses the mean of
those per-interval values over the steady part of the run (the window you pass). Note this in
the report: it is close to, but not identical to, a percentile over all requests.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).parent
PROM = os.environ.get("PROM_URL", "http://localhost:9090")
READS = ("list_notebooks", "get_notebook", "get_chunk")


def ts(s: str) -> float:
    return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()


def query(expr: str, at: float) -> float | None:
    url = f"{PROM}/api/v1/query?" + urllib.parse.urlencode({"query": expr, "time": at})
    with urllib.request.urlopen(url, timeout=30) as r:  # noqa: S310  # nosemgrep: local port-forward only
        res = json.load(r)["data"]["result"]
    return float(res[0]["value"][1]) if res else None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("tier")
    ap.add_argument("--start", required=True, help="ISO time, e.g. 2026-12-16T10:00:00Z")
    ap.add_argument("--end", required=True)
    a = ap.parse_args()
    start, end = ts(a.start), ts(a.end)
    w = f"{int(end - start)}s"
    sel = f'testid="{a.tier}"'

    def trend(metric: str, extra: str = "") -> dict[str, float | None]:
        lab = sel + (f",{extra}" if extra else "")
        return {f"p({q})": query(f"avg_over_time(max(k6_{metric}_p{q}{{{lab}}})[{w}:15s]) * 1000", end)
                for q in (50, 95, 99)}

    metrics: dict[str, dict] = {
        "http_reqs": {"values": {"rate": query(f"sum(increase(k6_http_reqs_total{{{sel}}}[{w}])) / {end - start}", end)}},
        "http_req_failed": {"values": {"rate": query(f"avg_over_time(avg(k6_http_req_failed_rate{{{sel}}})[{w}:15s])", end)}},
        "vus_max": {"values": {"max": query(f"max_over_time(sum(k6_vus{{{sel}}})[{w}:15s])", end)}},
        "http_req_duration{name:ask_question}": {"values": trend("http_req_duration", 'name="ask_question"')},
        # remote write exports time trends (durations and web vitals) in seconds; trend() returns ms
        "browser_web_vital_lcp": {"values": trend("browser_web_vital_lcp")},
        "browser_web_vital_fcp": {"values": trend("browser_web_vital_fcp")},
    }
    for n in READS:
        metrics[f"http_req_duration{{name:{n}}}"] = {"values": trend("http_req_duration", f'name="{n}"')}

    if metrics["http_reqs"]["values"]["rate"] is None:
        sys.exit(f"No k6 metrics with testid={a.tier} in Prometheus for that window; check --start/--end.")

    stamp = datetime.fromtimestamp(end, tz=timezone.utc).strftime("%Y-%m-%dT%H%M")
    out = HERE / f"results/{a.tier}-{stamp}.json"
    out.write_text(json.dumps({"source": "prometheus-rw", "window": [a.start, a.end], "metrics": metrics}, indent=1))
    print(f"Saved {out.relative_to(HERE)}")


if __name__ == "__main__":
    main()
