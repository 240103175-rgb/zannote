"""Build docs/load-testing/REPORT.md tier table from k6 summaries (+ optional infra snapshots).

    python report.py                     # uses results/<tier>-*.json (latest per tier)
Infra columns (DB CPU / connections / HPA replicas / cost) come from results/<tier>-infra.json,
written by `snapshot_infra.sh <tier>` at the end of each run (Prometheus queries).
"""

from __future__ import annotations

import glob
import json
import os
from pathlib import Path

HERE = Path(__file__).parent
CFG = json.loads((HERE / "config/tiers.json").read_text(encoding="utf-8"))
ORDER = ["smoke", "1k", "5k", "10k", "25k", "50k", "75k", "100k"]


def latest(tier: str) -> dict | None:
    files = sorted(f for f in glob.glob(str(HERE / f"results/{tier}-*.json")) if not f.endswith("-infra.json"))
    return json.loads(Path(files[-1]).read_text()) if files else None


def v(m: dict, name: str, stat: str) -> float | None:
    return m.get(name, {}).get("values", {}).get(stat)


def fmt(x: float | None, unit: str = "", digits: int = 0) -> str:
    return "—" if x is None else f"{x:,.{digits}f}{unit}"


def row(tier: str) -> str:
    t = CFG["tiers"][tier]
    d = latest(tier)
    infra_p = HERE / f"results/{tier}-infra.json"
    infra = json.loads(infra_p.read_text()) if infra_p.exists() else {}
    if d is None:
        return f"| {tier} | {t['users']:,} | {t['protocol_vus']:,} + {t['browser_vus']} | not run yet | | | | | | | | | |"
    m = d["metrics"]
    reads = [f"http_req_duration{{name:{n}}}" for n in ("list_notebooks", "get_notebook", "get_chunk")]
    p = {s: max((v(m, r, s) or 0) for r in reads) for s in ("p(50)", "p(95)", "p(99)")}
    return (
        f"| {tier} | {t['users']:,} | {fmt(v(m, 'vus_max', 'max'))} ({t['browser_vus']} browser) "
        f"| {fmt(v(m, 'http_reqs', 'rate'), digits=1)} "
        f"| {fmt(p['p(50)'], ' ms')} / {fmt(p['p(95)'], ' ms')} / {fmt(p['p(99)'], ' ms')} "
        f"| {fmt(v(m, 'http_req_duration{name:ask_question}', 'p(95)'), ' ms')} "
        f"| {fmt(v(m, 'browser_web_vital_lcp', 'p(75)') or v(m, 'browser_web_vital_lcp', 'p(95)'), ' ms')} / "
        f"{fmt(v(m, 'browser_web_vital_fcp', 'p(75)') or v(m, 'browser_web_vital_fcp', 'p(95)'), ' ms')} "
        f"| {fmt((v(m, 'http_req_failed', 'rate') or 0) * 100, ' %', 2)} "
        f"| {infra.get('db_cpu', '—')} / {infra.get('db_connections', '—')} "
        f"| {infra.get('api_replicas', '—')} | {infra.get('cost_estimate', '—')} |"
    )


def main() -> None:
    header = ("| Tier | Target users | VUs (protocol + browser) | Achieved RPS | Read API p50 / p95 / p99 "
              "| Ask p95 | LCP / FCP (browser) | Error % | DB CPU / conns | API pods (HPA) | Cost est. |\n"
              "|---|---|---|---|---|---|---|---|---|---|---|")
    table = "\n".join([header, *[row(t) for t in ORDER]])
    out = HERE.parent / "docs/load-testing/REPORT.md"
    text = out.read_text(encoding="utf-8")
    start, end = "<!-- TABLE:START -->", "<!-- TABLE:END -->"
    text = text[: text.index(start) + len(start)] + "\n" + table + "\n" + text[text.index(end):]
    out.write_text(text, encoding="utf-8")
    print(table)


if __name__ == "__main__":
    os.chdir(HERE)
    main()
