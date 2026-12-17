"""AI-assisted on-call responder (course part 4).

Alertmanager → POST /alertmanager → gather an evidence packet with STRICTLY READ-ONLY access
(Prometheus, Loki, Tempo, GitHub commits/deploys) → Gemini diagnosis → Telegram alert to the
team's phones with suspected root cause, affected endpoint, recent diff and recommended action.

Read-only is enforced in code (`ReadOnlyClient` refuses anything except GET) and in infra
(Grafana datasource tokens with Viewer role, GitHub fine-grained token with contents:read).
"""

from __future__ import annotations

import json
import logging
import os
import time
from dataclasses import dataclass, field
from typing import Any

import httpx
from fastapi import FastAPI, Header, HTTPException, Request

log = logging.getLogger("oncall")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
app = FastAPI(title="ZanNote AI On-Call Responder")

GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"
GEMINI_MODEL = "gemini-3.5-flash-lite"  # same default as apps/api/app/core/config.py
RUNBOOKS = "docs/infra/RUNBOOKS.md"


class ReadOnlyClient(httpx.Client):
    def request(self, method: str, url: Any, *args: Any, **kwargs: Any) -> httpx.Response:
        if method.upper() != "GET":
            raise PermissionError(f"on-call responder is read-only, refused {method} {url}")
        return super().request(method, url, *args, **kwargs)


@dataclass
class Evidence:
    alert: dict[str, Any]
    metrics: dict[str, Any] = field(default_factory=dict)
    error_logs: list[str] = field(default_factory=list)
    slow_traces: list[dict[str, Any]] = field(default_factory=list)
    recent_commits: list[dict[str, Any]] = field(default_factory=list)
    recent_deploys: list[dict[str, Any]] = field(default_factory=list)


PROMQL = {
    "error_rate_5m": 'sum(rate(zn_http_request_duration_seconds_count{status=~"5.."}[5m]))'
    " / sum(rate(zn_http_request_duration_seconds_count[5m]))",
    "p95_by_route": "topk(5, histogram_quantile(0.95, sum by (le, route) "
    "(rate(zn_http_request_duration_seconds_bucket[5m]))))",
    "errors_by_route": "topk(5, sum by (route, status) "
    '(rate(zn_http_request_duration_seconds_count{status=~"5.."}[5m])))',
    "circuit_open": "max by (integration) (zn_circuit_open)",
    "ready_pods": 'sum(kube_deployment_status_replicas_available{namespace="zannote-prod"}) by (deployment)',
    "pg_connections": "sum(pg_stat_activity_count)",
}


def _env(k: str, default: str = "") -> str:
    return os.environ.get(k, default)


def gather(alert: dict[str, Any], http: httpx.Client) -> Evidence:
    ev = Evidence(alert=alert)
    prom, loki, tempo = _env("PROM_URL"), _env("LOKI_URL"), _env("TEMPO_URL")
    for name, q in PROMQL.items():
        try:
            ev.metrics[name] = http.get(f"{prom}/api/v1/query", params={"query": q}).json()["data"]["result"][
                :5
            ]
        except Exception as exc:
            ev.metrics[name] = f"unavailable: {type(exc).__name__}"
    now_ns = int(time.time() * 1e9)
    try:
        r = http.get(
            f"{loki}/loki/api/v1/query_range",
            params={
                "query": '{namespace="zannote-prod"} | json | level=~"error|critical"',
                "start": now_ns - 15 * 60 * 10**9,
                "end": now_ns,
                "limit": 30,
            },
        )
        ev.error_logs = [line for s in r.json()["data"]["result"] for _, line in s["values"]][:30]
    except Exception:
        ev.error_logs = []
    try:
        r = http.get(
            f"{tempo}/api/search",
            params={"tags": "service.name=zannote-api", "minDuration": "2s", "limit": 5},
        )
        ev.slow_traces = r.json().get("traces", [])[:5]
    except Exception:
        ev.slow_traces = []
    gh_repo, gh_token = _env("GH_REPO"), _env("GH_READ_TOKEN")
    headers = {"Authorization": f"Bearer {gh_token}"} if gh_token else {}
    try:
        commits = http.get(
            f"https://api.github.com/repos/{gh_repo}/commits", params={"per_page": 5}, headers=headers
        ).json()
        ev.recent_commits = [
            {
                "sha": c["sha"][:7],
                "msg": c["commit"]["message"].splitlines()[0],
                "date": c["commit"]["author"]["date"],
            }
            for c in commits
        ]
        deps = (
            http.get(
                f"https://api.github.com/repos/{gh_repo}/actions/runs",
                params={"per_page": 5, "event": "push", "branch": "main"},
                headers=headers,
            )
            .json()
            .get("workflow_runs", [])
        )
        ev.recent_deploys = [
            {"name": d["name"], "sha": d["head_sha"][:7], "status": d["conclusion"], "at": d["updated_at"]}
            for d in deps
        ]
    except Exception as exc:
        ev.recent_deploys = [{"error": f"github unavailable: {type(exc).__name__}"}]
    return ev


DIAGNOSE_PROMPT = """You are the on-call SRE assistant for ZanNote (FastAPI + Postgres/pgvector
+ Redis + Gemini on k3s). Using ONLY the evidence below, produce a diagnosis. If the evidence is
insufficient, say so. Correlate timing of the alert with recent deploys/commits.
Return ONLY JSON: {{"suspected_root_cause": "...", "confidence": "low|medium|high",
"affected_endpoint": "...", "suspect_commit": "<sha or null>",
"recommended_action": "rollback|scale|disable-integration|investigate",
"runbook": "docs/infra/RUNBOOKS.md#...", "summary_ru": "<=3 sentences in Russian"}}

EVIDENCE:
{evidence}"""


def gemini_url() -> str:
    """Google refuses the cluster's egress, so GEMINI_BASE_URL points at the relay there (#215)."""
    base = _env("GEMINI_BASE_URL") or GEMINI_BASE_URL
    return f"{base.rstrip('/')}/models/{_env('GEMINI_MODEL') or GEMINI_MODEL}:generateContent"


def _first_value(result: Any) -> str:
    """Value of the first Prometheus sample, or a dash when there is none."""
    try:
        return str(round(float(result[0]["value"][1]), 4))
    except (IndexError, KeyError, TypeError, ValueError):
        return "—"


def fallback(ev: Evidence) -> dict[str, Any]:
    """Diagnosis without the LLM: the raw numbers and the runbook, never a guessed cause."""
    return {
        "confidence": "нет, ИИ недоступен",
        "summary_ru": "ИИ-диагноз недоступен, причина не определена. "
        f"Доля 5xx: {_first_value(ev.metrics.get('error_rate_5m'))}, "
        f"соединений с БД: {_first_value(ev.metrics.get('pg_connections'))}, "
        f"ошибок в логах за 15 мин: {len(ev.error_logs)}.",
        "affected_endpoint": "не определён",
        "suspect_commit": "не определён",
        "recommended_action": "investigate",
        "runbook": RUNBOOKS,
    }


def safe_diagnose(ev: Evidence) -> dict[str, Any]:
    """The page must reach the phone even when the LLM is down (Gemini may be the incident)."""
    try:
        return diagnose(ev)
    except (httpx.HTTPError, LookupError, TypeError, ValueError) as exc:
        log.warning("diagnosis failed: %s", type(exc).__name__)
        return fallback(ev)


def diagnose(ev: Evidence) -> dict[str, Any]:
    key = _env("GEMINI_API_KEY")
    packet = json.dumps(ev.__dict__, ensure_ascii=False, default=str)[:60_000]
    if not key:
        return fallback(ev)
    r = httpx.post(
        gemini_url(),
        headers={"x-goog-api-key": key},
        timeout=40,
        json={
            "contents": [{"parts": [{"text": DIAGNOSE_PROMPT.format(evidence=packet)}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0},
        },
    )
    r.raise_for_status()
    parsed = json.loads(r.json()["candidates"][0]["content"]["parts"][0]["text"])
    if not isinstance(parsed, dict):
        raise ValueError("diagnosis is not a JSON object")
    return parsed


def format_alert(alert: dict[str, Any], d: dict[str, Any], ev: Evidence) -> str:
    labels, ann = alert.get("labels", {}), alert.get("annotations", {})
    status = "🔥 FIRING" if alert.get("status") == "firing" else "✅ RESOLVED"
    deploy = ev.recent_deploys[0] if ev.recent_deploys else {}
    return (
        f"{status} {labels.get('alertname')} [{labels.get('severity', 'page')}]\n"
        f"{ann.get('summary', '')}\n\n"
        f"🤖 Диагноз ({d.get('confidence')}): {d.get('summary_ru')}\n"
        f"Эндпоинт: {d.get('affected_endpoint')}\n"
        f"Подозреваемый коммит: {d.get('suspect_commit')}\n"
        f"Последний деплой: {deploy.get('sha')} {deploy.get('status')} {deploy.get('at')}\n"
        f"Рекомендация: {d.get('recommended_action')} → {d.get('runbook')}\n"
        f"Grafana: {_env('GRAFANA_URL', 'https://obs.zannote.kz')}/d/zannote-red"
    )


def send_telegram(text: str) -> None:
    token, chat = _env("ONCALL_TG_TOKEN"), _env("ONCALL_TG_CHAT")
    if not (token and chat):
        log.warning("telegram not configured: page not sent")
        return
    try:
        r = httpx.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json={"chat_id": chat, "text": text[:4000]},
            timeout=10,
        )
        log.info("telegram sendMessage status=%s", r.status_code)  # status only: no text, no token
    except httpx.HTTPError as e:
        log.warning("telegram sendMessage failed: %s", type(e).__name__)


@app.post("/alertmanager")
async def alertmanager(request: Request, authorization: str | None = Header(None)) -> dict[str, int]:
    if authorization != f"Bearer {_env('ONCALL_WEBHOOK_TOKEN')}":
        raise HTTPException(401)
    payload = await request.json()
    handled = 0
    with ReadOnlyClient(timeout=10) as http:
        for alert in payload.get("alerts", []):
            if alert.get("status") == "resolved":
                send_telegram(format_alert(alert, {"summary_ru": "Инцидент закрыт."}, Evidence(alert)))
            else:
                # send the raw page immediately (<2 min SLA), then the AI packet
                send_telegram(
                    f"🔥 {alert.get('labels', {}).get('alertname')}: "
                    f"{alert.get('annotations', {}).get('summary', '')} — собираю диагностику…"
                )
                t0 = time.monotonic()
                ev = gather(alert, http)
                gathered = time.monotonic()
                d = safe_diagnose(ev)
                send_telegram(format_alert(alert, d, ev))
                # outcome only: names, counts and timings, never the alert text or the evidence
                log.info(
                    "page handled alert=%s confidence=%s metrics=%d error_logs=%d slow_traces=%d "
                    "gather_ms=%d total_ms=%d",
                    alert.get("labels", {}).get("alertname"),
                    # confidence can come from LLM output: one short line, no log forging
                    " ".join(str(d.get("confidence")).split())[:40],
                    len(ev.metrics),
                    len(ev.error_logs),
                    len(ev.slow_traces),
                    (gathered - t0) * 1000,
                    (time.monotonic() - t0) * 1000,
                )
            handled += 1
    return {"handled": handled}


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok"}
