"""Read-only platform evidence from the live cluster (DEV, observability, alert path, DEV drills).

Runs in the `platform-evidence` workflow with the CI kubeconfig. It prints names, counts,
timings, hashes and booleans only. Secret values are never printed: database URLs are reduced
to short hashes of host and database name, so DEV and PROD can be compared without exposing them.
Writes Markdown to $OUT/evidence.md and a trace id to $OUT/trace_id.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import UTC, datetime

OUT = os.environ.get("OUT", "evidence")
PROD, DEV, OBS = "zannote-prod", "zannote-dev", "observability"
PROM = f"/api/v1/namespaces/{OBS}/services/kube-prometheus-stack-prometheus:9090/proxy"
AM = f"/api/v1/namespaces/{OBS}/services/kube-prometheus-stack-alertmanager:9093/proxy"
LOKI = f"/api/v1/namespaces/{OBS}/services/loki-gateway:80/proxy"
TEMPO = f"/api/v1/namespaces/{OBS}/services/tempo:3100/proxy"
lines: list[str] = []


def now() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def w(s: str = "") -> None:
    print(s, flush=True)
    lines.append(s)


def sh(*args: str, timeout: int = 60) -> str:
    try:
        r = subprocess.run(args, capture_output=True, text=True, timeout=timeout, check=False)
    except subprocess.TimeoutExpired:
        return "<timeout>"
    return (r.stdout or "") + (r.stderr if r.returncode else "")


def block(title: str, text: str) -> None:
    w(f"\n### {title}\n```\n{text.strip()[:6000]}\n```")


def raw(path: str) -> dict:
    out = sh("kubectl", "get", "--raw", path)
    try:
        return json.loads(out)
    except json.JSONDecodeError:
        return {"error": out[:300]}


def prom(q: str) -> list:
    return raw(f"{PROM}/api/v1/query?" + urllib.parse.urlencode({"query": q})).get("data", {}).get(
        "result", []
    )


def http(url: str, headers: dict[str, str] | None = None) -> tuple[int, float]:
    t = time.monotonic()
    req = urllib.request.Request(url, headers={"User-Agent": "zannote-evidence", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            code = r.status
    except urllib.error.HTTPError as e:
        code = e.code
    except Exception:  # noqa: BLE001 - connection failures are part of the evidence
        code = 0
    return code, round((time.monotonic() - t) * 1000)


def redact(s: str) -> str:
    s = re.sub(r"bot[0-9]+:[A-Za-z0-9_-]+", "bot<redacted>", s)
    s = re.sub(r"(key|token|access_token)=[^&\s\"]+", r"\1=<redacted>", s, flags=re.I)
    return re.sub(r"(Bearer|token)\s+[A-Za-z0-9._-]{12,}", r"\1 <redacted>", s)


def h8(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()[:8]


def db_fingerprint(ns: str) -> str:
    pod = sh("kubectl", "-n", ns, "get", "pod", "-l", "app=api", "--field-selector=status.phase=Running",
             "-o", "jsonpath={.items[0].metadata.name}").strip()
    if not pod:
        return "no running api pod"
    code = ("import os,urllib.parse as u;p=u.urlparse(os.environ.get('ZN_DATABASE_URL',''));"
            "print(p.hostname or '', p.path.lstrip('/'), os.environ.get('ZN_ENV',''),"
            " os.environ.get('ZN_LLM_MODE',''), os.environ.get('ZN_POLAR_MODE',''))")
    parts = sh("kubectl", "-n", ns, "exec", pod, "-c", "api", "--", "python", "-c", code).split()
    if len(parts) < 2:
        return "unreadable"
    host, db, *rest = parts + ["", "", ""]
    return f"db_host#{h8(host)} db_name#{h8(db)} ZN_ENV={rest[0]} ZN_LLM_MODE={rest[1]} ZN_POLAR_MODE={rest[2]}"


def dev_section() -> None:
    w("\n## 1. DEV environment")
    block("DNS (1.1.1.1)", "\n".join(
        f"{h}: {sh('dig', '+short', 'A', h, '@1.1.1.1').strip() or '<no answer>'}"
        for h in ("zannote.kz", "api.zannote.kz", "dev.zannote.kz", "obs.zannote.kz")))
    rows = []
    for url in ("https://dev.zannote.kz/", "https://dev.zannote.kz/api/readyz", "https://zannote.kz/",
                "https://api.zannote.kz/readyz", "https://obs.zannote.kz/login"):
        rows.append(f"{url}  HTTP {http(url)[0]}  {http(url)[1]} ms")
    block("HTTPS", "\n".join(rows))
    cert = sh("bash", "-c", "echo | openssl s_client -connect dev.zannote.kz:443 -servername dev.zannote.kz "
              "2>/dev/null | openssl x509 -noout -issuer -enddate")
    block("dev.zannote.kz certificate", cert)
    block("Namespaces", sh("kubectl", "get", "ns"))
    for ns in (DEV, PROD):
        block(f"Workloads in {ns}", sh("kubectl", "-n", ns, "get", "pods,deploy,rollout,hpa,pdb", "-o", "wide"))
        block(f"Secret names in {ns} (names only)", sh("kubectl", "-n", ns, "get", "secret,externalsecret"))
    for app in ("zannote-dev", "zannote-prod"):
        block(f"Argo CD {app}", sh("kubectl", "-n", "argocd", "get", "application", app, "-o",
                                   "jsonpath=sync={.status.sync.status} health={.status.health.status} "
                                   "revision={.status.sync.revision} image.tag={.spec.source.helm.parameters"
                                   "[?(@.name==\"image.tag\")].value}"))
    dev_fp, prod_fp = db_fingerprint(DEV), db_fingerprint(PROD)
    block("Configuration fingerprints (hashes, not values)", f"dev : {dev_fp}\nprod: {prod_fp}")
    same = dev_fp.split()[:2] == prod_fp.split()[:2]
    w(f"\nDEV uses the same database as PROD: **{same}**")


def traffic() -> str:
    tid = secrets.token_hex(16)
    codes = []
    for i in range(30):
        span = secrets.token_hex(8)
        hdr = {"traceparent": f"00-{tid}-{span}-01"}
        url = "https://api.zannote.kz/v1/library" if i % 3 else "https://api.zannote.kz/readyz"
        codes.append(http(url, hdr))
    with open(f"{OUT}/trace_id", "w") as f:
        f.write(tid)
    ok = sum(1 for c, _ in codes if c == 200)
    lat = sorted(ms for _, ms in codes)
    w(f"\nTest traffic at {now()}: 30 GET (readyz + /v1/library) with W3C traceparent trace id "
      f"`{tid}`: {ok}/30 HTTP 200, client latency p50 {lat[15]} ms, max {lat[-1]} ms.")
    return tid


def fmt(res: list, label: str) -> str:
    out = []
    for r in res[:15]:
        m = {k: v for k, v in r["metric"].items() if k in (label, "status", "kind", "integration", "outcome", "state")}
        out.append(f"{json.dumps(m, ensure_ascii=False)} = {float(r['value'][1]):.4g}")
    return "\n".join(out) or "<no data>"


def otel_section() -> None:
    w("\n## 2. Observability stack")
    block("Pods in observability", sh("kubectl", "-n", OBS, "get", "pods", "-o", "wide"))
    tid = traffic()
    time.sleep(45)  # batch export + scrape interval
    qs = {
        "Request rate by route, prod (req/s, 5m)":
            ('sum by (route) (rate(zn_http_request_duration_seconds_count{namespace="zannote-prod"}[5m]))', "route"),
        "5xx ratio, prod (5m)":
            ('sum(rate(zn_http_request_duration_seconds_count{namespace="zannote-prod",status=~"5.."}[5m])) / '
             'sum(rate(zn_http_request_duration_seconds_count{namespace="zannote-prod"}[5m]))', "x"),
        "Latency p50/p95/p99, prod (s, 5m)": (
            'label_replace(histogram_quantile(0.5, sum by (le) (rate(zn_http_request_duration_seconds_bucket{namespace="zannote-prod"}[5m]))),"q","p50","","") or '
            'label_replace(histogram_quantile(0.95, sum by (le) (rate(zn_http_request_duration_seconds_bucket{namespace="zannote-prod"}[5m]))),"q","p95","","") or '
            'label_replace(histogram_quantile(0.99, sum by (le) (rate(zn_http_request_duration_seconds_bucket{namespace="zannote-prod"}[5m]))),"q","p99","","")', "q"),
        "CPU used / requested by pod, prod":
            ('sum by (pod) (rate(container_cpu_usage_seconds_total{namespace="zannote-prod",container!=""}[5m])) / '
             'sum by (pod) (kube_pod_container_resource_requests{namespace="zannote-prod",resource="cpu"})', "pod"),
        "Memory working set / limit by pod, prod":
            ('sum by (pod) (container_memory_working_set_bytes{namespace="zannote-prod",container!=""}) / '
             'sum by (pod) (kube_pod_container_resource_limits{namespace="zannote-prod",resource="memory"})', "pod"),
        "Pods not Ready (all app namespaces)":
            ('sum by (namespace) (kube_pod_status_ready{namespace=~"zannote-.*",condition="false"})', "namespace"),
        "HPA current replicas": ('kube_horizontalpodautoscaler_status_current_replicas', "horizontalpodautoscaler"),
        "Postgres connections by state": ("sum by (state) (pg_stat_activity_count)", "state"),
        "External calls by integration/outcome (1h)":
            ("sum by (integration, outcome) (increase(zn_external_calls_total[1h]))", "integration"),
        "Circuit breakers open": ("max by (integration) (zn_circuit_open)", "integration"),
        "Scrape targets up": ("sum by (job) (up)", "job"),
    }
    for title, (q, label) in qs.items():
        block(title, fmt(prom(q), label))
    tr = raw(f"{TEMPO}/api/traces/{tid}")
    spans = [(s.get("name"), (int(s.get("endTimeUnixNano", 0)) - int(s.get("startTimeUnixNano", 0))) // 1_000_000)
             for b in tr.get("batches", tr.get("resourceSpans", [])) for ss in b.get("scopeSpans", b.get("instrumentationLibrarySpans", []))
             for s in ss.get("spans", [])]
    block(f"Tempo trace {tid}", f"spans: {len(spans)}\n" + "\n".join(f"{n}  {ms} ms" for n, ms in spans[:25])
          if spans else json.dumps(tr)[:400])
    start = int((time.time() - 900) * 1e9)
    lq = urllib.parse.urlencode({"query": f'{{namespace="zannote-prod"}} |= "{tid}"', "limit": "8", "start": str(start)})
    lk = raw(f"{LOKI}/loki/api/v1/query_range?{lq}")
    logs = [v[1] for s in lk.get("data", {}).get("result", []) for v in s.get("values", [])]
    keep = ("event", "level", "trace_id", "span_id", "route", "path", "status", "status_code", "duration_ms", "method")
    clean = []
    for line in logs[:8]:
        try:
            d = json.loads(line)
            clean.append(json.dumps({k: d[k] for k in keep if k in d}, ensure_ascii=False))
        except json.JSONDecodeError:
            clean.append("<non-JSON line>")
    block(f"Loki: app log lines with trace_id {tid} (fields filtered)", f"matched: {len(logs)}\n" + "\n".join(clean))


def am_counter(integration: str) -> str:
    res = prom(f'sum(alertmanager_notifications_total{{integration="{integration}"}})')
    fail = prom(f'sum(alertmanager_notifications_failed_total{{integration="{integration}"}})')
    v = lambda r: r[0]["value"][1] if r else "n/a"  # noqa: E731
    return f"{integration}: sent={v(res)} failed={v(fail)}"


def inject(alerts: list[dict]) -> int:
    """POST to Alertmanager through a port-forward: the API-server service proxy refuses the body."""
    pf = subprocess.Popen(["kubectl", "-n", OBS, "port-forward", "svc/kube-prometheus-stack-alertmanager",
                           "19093:9093"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(20):
            time.sleep(1)
            try:
                req = urllib.request.Request("http://127.0.0.1:19093/api/v2/alerts", method="POST",
                                             data=json.dumps(alerts).encode(),
                                             headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=10) as r:
                    return r.status
            except urllib.error.HTTPError as e:
                return e.code
            except OSError:
                continue
        return 0
    finally:
        pf.terminate()


def alert_section() -> None:
    w("\n## 3. Alert path drill (synthetic alert, not an incident)")
    before = [am_counter("webhook"), am_counter("telegram")]
    t0 = time.time()
    alert = [{"labels": {"alertname": "GameDayDrillSyntheticPage", "severity": "page", "namespace": DEV,
                         "service": "api", "drill": "true"},
              "annotations": {"summary": "GAME DAY DRILL: synthetic page injected by the platform-evidence "
                                         "workflow. No real incident. Ignore."},
              "startsAt": now(), "endsAt": datetime.fromtimestamp(t0 + 300, UTC).strftime("%Y-%m-%dT%H:%M:%SZ")}]
    path = f"{OUT}/alert.json"
    with open(path, "w") as f:
        json.dump(alert, f)
    w(f"Injected at {now()}: HTTP {inject(alert)}")
    seen = None
    for _ in range(36):  # up to ~3 min
        time.sleep(5)
        after = [am_counter("webhook"), am_counter("telegram")]
        if after != before and seen is None:
            seen = round(time.time() - t0)
        if seen is not None and time.time() - t0 > seen + 30:
            break
    block("Alertmanager notification counters (before → after)",
          f"before: {before}\nafter : {[am_counter('webhook'), am_counter('telegram')]}\n"
          f"first counter change after: {seen} s (Prometheus scrape interval adds up to 30 s)")
    alerts = raw(f"{AM}/api/v2/alerts")
    drills = [{"name": a["labels"].get("alertname"), "state": a.get("status", {}).get("state"),
               "receivers": [r.get("name") for r in a.get("receivers", [])]}
              for a in (alerts if isinstance(alerts, list) else [])
              if a.get("labels", {}).get("drill") == "true"]
    block("Alertmanager: active drill alert", json.dumps(drills, ensure_ascii=False))
    handled = None
    for _ in range(24):  # the counter loop above already waited; poll the responder up to 2 more min
        logs = sh("kubectl", "-n", OBS, "logs", "deploy/oncall-responder", "--since=10m")
        if "page handled alert=GameDayDrillSyntheticPage" in logs:
            handled = round(time.time() - t0)
            break
        time.sleep(5)
    w(f"\nResponder logged `page handled` for the drill alert: "
      f"{'within ' + str(handled) + ' s of injection (upper bound: polling)' if handled is not None else 'NOT seen'}")
    keep = [ln for ln in logs.splitlines() if "/healthz" not in ln]
    block("AI on-call responder log (last 10 min, health checks dropped, tokens redacted)", redact("\n".join(keep))[-3000:])


def wait_ready(ns: str, app: str, old: str, t0: float) -> tuple[float | None, list[str]]:
    codes: list[str] = []
    for _ in range(90):
        code, _ = http("https://dev.zannote.kz/api/readyz")
        codes.append(str(code))
        out = sh("kubectl", "-n", ns, "get", "pod", "-l", f"app={app}", "-o",
                 'jsonpath={range .items[*]}{.metadata.name} {.status.conditions[?(@.type=="Ready")].status}{"\\n"}{end}')
        ready = [ln for ln in out.splitlines() if ln.endswith(" True") and not ln.startswith(old)]
        if ready:
            return round(time.time() - t0, 1), codes
        time.sleep(2)
    return None, codes


def drill(app: str) -> None:
    pod = sh("kubectl", "-n", DEV, "get", "pod", "-l", f"app={app}", "-o", "jsonpath={.items[0].metadata.name}").strip()
    if not pod:
        w(f"\nDrill {app}: no pod in {DEV}, skipped.")
        return
    t0 = time.time()
    w(f"\n### Drill: delete pod `{pod}` ({DEV}) at {now()}")
    w(sh("kubectl", "-n", DEV, "delete", "pod", pod, "--wait=false").strip())
    took, codes = wait_ready(DEV, app, pod, t0)
    w(f"Replacement pod Ready after: **{took} s**. dev /api/readyz codes while recovering "
      f"(every ~2 s): {' '.join(codes)}")
    block(f"{DEV} {app} pods after drill", sh("kubectl", "-n", DEV, "get", "pod", "-l", f"app={app}", "-o", "wide"))
    block(f"Prod untouched: {PROD} pods", sh("kubectl", "-n", PROD, "get", "pods"))


def secret_keys(name: str) -> str:
    out = sh("kubectl", "-n", OBS, "get", "secret", name, "-o", "jsonpath={.data}")
    try:
        return f"{name}: keys={sorted(json.loads(out))}"
    except json.JSONDecodeError:
        return f"{name}: {out.strip()[:120]}"


def diag_section() -> None:
    w("\n## 4. Alert path diagnostics (read-only)")
    block("oncall-responder: image, status, events", "\n".join([
        sh("kubectl", "-n", OBS, "get", "deploy", "oncall-responder", "-o",
           "jsonpath=image={.spec.template.spec.containers[0].image} ready={.status.readyReplicas}"),
        redact(sh("kubectl", "-n", OBS, "describe", "pod", "-l", "app=oncall-responder"))[-1500:],
    ]))
    block("Secrets used by the alert path (key names only)", "\n".join(
        secret_keys(n) for n in ("oncall-responder", "oncall-webhook", "oncall-telegram", "grafana-admin")))
    tok = sh("kubectl", "-n", OBS, "get", "secret", "oncall-telegram", "-o", "jsonpath={.data.token}")
    try:
        import base64
        placeholder = base64.b64decode(tok).decode().strip() in ("", "unset")
    except Exception:  # noqa: BLE001
        placeholder = None
    w(f"\nTelegram token for Alertmanager is the bootstrap placeholder: **{placeholder}**")
    block("Alertmanager notifications by integration (total / failed, since start)", "\n".join(
        f"{r['metric'].get('integration')}: {r['value'][1]}" for r in prom(
            'sum by (integration) (alertmanager_notifications_total)')) + "\n--- failed\n" + "\n".join(
        f"{r['metric'].get('integration')}: {r['value'][1]}" for r in prom(
            'sum by (integration) (alertmanager_notifications_failed_total)')))
    block("Firing alerts now", json.dumps([a["labels"].get("alertname") for a in (
        raw(f"{AM}/api/v2/alerts") if isinstance(raw(f"{AM}/api/v2/alerts"), list) else [])]))


def trace_section() -> None:
    w("\n## 5. Log → trace correlation (real traffic, last 30 min)")
    start = int((time.time() - 1800) * 1e9)
    q = urllib.parse.urlencode({"query": '{namespace="zannote-prod"} |= "trace_id"', "limit": "200",
                                "start": str(start)})
    lk = raw(f"{LOKI}/loki/api/v1/query_range?{q}")
    lines = [v[1] for st in lk.get("data", {}).get("result", []) for v in st.get("values", [])]
    keep = ("event", "level", "trace_id", "route", "method", "status", "duration_ms", "timestamp")
    parsed = []
    for line in lines:
        try:
            d = json.loads(line)
        except json.JSONDecodeError:
            continue
        if d.get("trace_id"):
            parsed.append({k: d[k] for k in keep if k in d})
    w(f"\nLoki lines with a trace_id in zannote-prod (30 min): {len(parsed)}")
    found = None
    for d in parsed[:60]:
        tr = raw(f"{TEMPO}/api/traces/{d['trace_id']}")
        spans = [s for b in tr.get("batches", []) for ss in b.get("scopeSpans", []) for s in ss.get("spans", [])]
        if spans:
            found = (d, spans)
            break
    if found:
        d, spans = found
        block(f"Log line (fields filtered) → trace {d['trace_id']}", json.dumps(d, ensure_ascii=False))
        block(f"Tempo trace {d['trace_id']}: {len(spans)} spans", "\n".join(
            f"{s.get('name')}  {(int(s.get('endTimeUnixNano', 0)) - int(s.get('startTimeUnixNano', 0))) // 1_000_000} ms"
            for s in spans[:30]))
        with open(f"{OUT}/trace_id", "w") as f:
            f.write(d["trace_id"])
    else:
        w("No log line's trace was found in Tempo (tail sampling keeps errors, > 2 s, and 20 % of the rest).")
    total = raw(f"{LOKI}/loki/api/v1/query?" + urllib.parse.urlencode(
        {"query": 'sum(count_over_time({namespace="zannote-prod"}[30m]))'}))
    w(f"\nAll Loki lines in zannote-prod (30 min): {json.dumps(total.get('data', {}).get('result', []))[:200]}")
    sample = [line for line in lines[:1]] or [v[1] for st in raw(f"{LOKI}/loki/api/v1/query_range?" + urllib.parse.urlencode(
        {"query": '{namespace="zannote-prod", container="api"}', "limit": "1", "start": str(start)})).get(
        "data", {}).get("result", []) for v in st.get("values", [])][:1]
    for line in sample:
        try:
            w(f"Field names of one api log line: {sorted(json.loads(line))}")
        except json.JSONDecodeError:
            w("One api log line is not JSON.")
    now_s = int(time.time())
    srch = raw(f"{TEMPO}/api/search?" + urllib.parse.urlencode({"limit": "5", "start": str(now_s - 3600), "end": str(now_s)}))
    block("Tempo search: 5 most recent traces (1 h)", json.dumps(
        [{"traceID": t.get("traceID"), "root": t.get("rootServiceName"), "name": t.get("rootTraceName"),
          "ms": t.get("durationMs")} for t in srch.get("traces", [])], ensure_ascii=False, indent=0)
        if "traces" in srch else json.dumps(srch)[:300])
    if found:
        return
    http = raw(f"{TEMPO}/api/search?" + urllib.parse.urlencode(
        {"q": '{ name =~ "(GET|POST|PATCH|DELETE) /.*" }', "limit": "5", "start": str(now_s - 3600), "end": str(now_s)}))
    for t in http.get("traces", []):
        tid = t.get("traceID", "")
        tr = raw(f"{TEMPO}/api/traces/{tid}")
        spans = [s for b in tr.get("batches", []) for ss in b.get("scopeSpans", []) for s in ss.get("spans", [])]
        if not spans:
            continue
        block(f"Real request trace {tid} ({t.get('rootTraceName')}): {len(spans)} spans", "\n".join(
            f"{sp.get('name')}  {(int(sp.get('endTimeUnixNano', 0)) - int(sp.get('startTimeUnixNano', 0))) // 1_000_000} ms"
            for sp in spans[:30]))
        lq = urllib.parse.urlencode({"query": f'{{namespace="zannote-prod"}} |= "{tid}"', "limit": "20",
                                     "start": str(int((time.time() - 3600) * 1e9))})
        hits = [v[1] for st in raw(f"{LOKI}/loki/api/v1/query_range?{lq}").get("data", {}).get("result", [])
                for v in st.get("values", [])]
        w(f"Loki lines carrying this trace id (1 h): {len(hits)}")
        with open(f"{OUT}/trace_id", "w") as f:
            f.write(tid)
        break

def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    w(f"# Platform evidence — run {os.environ.get('GITHUB_RUN_ID', 'local')} at {now()}")
    w("Collected by `scripts/ci/evidence/collect.py` (read-only except the opt-in drills).")
    for name in sys.argv[1:]:
        {"dev": dev_section, "otel": otel_section, "alert": alert_section,
         "drill": lambda: (drill("api"), drill("worker")), "diag": diag_section, "trace": trace_section}[name]()
    with open(f"{OUT}/evidence.md", "w") as f:
        f.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
