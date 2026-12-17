from pathlib import Path

import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from oncall import responder
from oncall.responder import Evidence, ReadOnlyClient, format_alert, gather


def test_read_only_client_refuses_writes() -> None:
    with ReadOnlyClient() as c:
        for method in ("POST", "PUT", "PATCH", "DELETE"):
            with pytest.raises(PermissionError):
                c.request(method, "http://prom/api/v1/admin/tsdb/delete_series")


@respx.mock
def test_gather_builds_evidence_packet(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PROM_URL", "http://prom")
    monkeypatch.setenv("LOKI_URL", "http://loki")
    monkeypatch.setenv("TEMPO_URL", "http://tempo")
    monkeypatch.setenv("GH_REPO", "team/zannote")
    respx.get("http://prom/api/v1/query").mock(
        return_value=httpx.Response(200, json={"data": {"result": [{"value": [0, "0.12"]}]}})
    )
    respx.get("http://loki/loki/api/v1/query_range").mock(
        return_value=httpx.Response(
            200, json={"data": {"result": [{"values": [["1", '{"event":"x","level":"error"}']]}]}}
        )
    )
    respx.get("http://tempo/api/search").mock(
        return_value=httpx.Response(200, json={"traces": [{"traceID": "abc"}]})
    )
    respx.get("https://api.github.com/repos/team/zannote/commits").mock(
        return_value=httpx.Response(
            200,
            json=[
                {
                    "sha": "deadbeef123",
                    "commit": {"message": "feat: x\n\nRefs #7", "author": {"date": "2026-12-12"}},
                }
            ],
        )
    )
    respx.get("https://api.github.com/repos/team/zannote/actions/runs").mock(
        return_value=httpx.Response(
            200,
            json={
                "workflow_runs": [
                    {
                        "name": "deploy-prod",
                        "head_sha": "deadbeef123",
                        "conclusion": "success",
                        "updated_at": "2026-12-12",
                    }
                ]
            },
        )
    )
    with ReadOnlyClient() as c:
        ev = gather({"labels": {"alertname": "ApiHighErrorRate"}}, c)
    assert ev.metrics["error_rate_5m"][0]["value"][1] == "0.12"
    assert ev.error_logs and ev.slow_traces[0]["traceID"] == "abc"
    assert ev.recent_commits[0] == {"sha": "deadbee", "msg": "feat: x", "date": "2026-12-12"}
    msg = format_alert(
        {"status": "firing", "labels": {"alertname": "ApiHighErrorRate"}},
        {
            "summary_ru": "Рост 5xx после деплоя",
            "suspect_commit": "deadbee",
            "recommended_action": "rollback",
            "confidence": "high",
        },
        ev,
    )
    assert "rollback" in msg and "deadbee" in msg and "FIRING" in msg


def test_evidence_defaults() -> None:
    assert Evidence(alert={}).recent_deploys == []


ALERT = {
    "status": "firing",
    "labels": {"alertname": "ApiHighErrorRate", "severity": "page"},
    "annotations": {"summary": "5xx > 5 %"},
}


def _page(monkeypatch: pytest.MonkeyPatch) -> tuple[int, list[str]]:
    """Post one firing alert to the webhook; return the status and what the phone received."""
    sent: list[str] = []
    monkeypatch.setenv("ONCALL_WEBHOOK_TOKEN", "hook")
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(responder, "send_telegram", sent.append)
    monkeypatch.setattr(responder, "gather", lambda alert, http: Evidence(alert=alert))
    client = TestClient(responder.app, raise_server_exceptions=False)
    r = client.post("/alertmanager", json={"alerts": [ALERT]}, headers={"Authorization": "Bearer hook"})
    return r.status_code, sent


@respx.mock
def test_diagnosis_uses_configured_relay_and_model(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_BASE_URL", "https://relay.test/v1beta")
    monkeypatch.setenv("GEMINI_MODEL", "model-x")
    answer = {"candidates": [{"content": {"parts": [{"text": '{"summary_ru": "Упал Gemini"}'}]}}]}
    route = respx.post("https://relay.test/v1beta/models/model-x:generateContent").mock(
        return_value=httpx.Response(200, json=answer)
    )
    status, sent = _page(monkeypatch)
    assert status == 200 and route.called
    assert "Упал Gemini" in sent[-1]


@pytest.mark.parametrize(
    "reply",
    [
        httpx.Response(403, json={"error": {"message": "User location is not supported"}}),
        httpx.Response(200, json={"candidates": []}),
        httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "[]"}]}}]}),
        httpx.ConnectTimeout("timeout"),
    ],
)
@respx.mock
def test_phone_gets_the_packet_when_gemini_fails(
    monkeypatch: pytest.MonkeyPatch, reply: httpx.Response | Exception
) -> None:
    respx.post(url__regex=r".*:generateContent").mock(side_effect=[reply])
    status, sent = _page(monkeypatch)
    assert status == 200  # a 5xx would make Alertmanager retry and page again
    assert len(sent) == 2
    assert "ApiHighErrorRate" in sent[-1] and "RUNBOOKS.md" in sent[-1]
    assert "test-key" not in "".join(sent)


def test_manifest_runs_an_image_that_ci_pushes() -> None:
    root = Path(__file__).resolve().parents[2]
    manifest = (root / "infra/observability/oncall-responder.yaml").read_text()
    workflow = (root / ".github/workflows/deploy-prod.yml").read_text()
    assert "/oncall:latest" in manifest
    assert "docker push $REGISTRY/oncall:latest" in workflow
    assert "GEMINI_BASE_URL" in manifest  # Google refuses the cluster's egress without the relay


def test_send_telegram_logs_status_without_text(monkeypatch, caplog):  # type: ignore[no-untyped-def]
    monkeypatch.setenv("ONCALL_TG_TOKEN", "t0k")
    monkeypatch.setenv("ONCALL_TG_CHAT", "-1")
    caplog.set_level(20, logger="oncall")
    with respx.mock:
        route = respx.post("https://api.telegram.org/bott0k/sendMessage").mock(
            return_value=httpx.Response(200)
        )
        responder.send_telegram("secret page text")
    assert route.called
    assert "status=200" in caplog.text
    assert "secret page text" not in caplog.text and "t0k" not in caplog.text


def test_send_telegram_unconfigured_warns(monkeypatch, caplog):  # type: ignore[no-untyped-def]
    monkeypatch.delenv("ONCALL_TG_TOKEN", raising=False)
    responder.send_telegram("x")
    assert "not configured" in caplog.text


def test_page_outcome_is_logged_without_alert_text(monkeypatch, caplog):  # type: ignore[no-untyped-def]
    monkeypatch.setenv("ONCALL_WEBHOOK_TOKEN", "wh")
    monkeypatch.delenv("ONCALL_TG_TOKEN", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(responder, "gather", lambda alert, http: Evidence(alert=alert))
    caplog.set_level(20, logger="oncall")
    alert = {
        "status": "firing",
        "labels": {"alertname": "DrillX"},
        "annotations": {"summary": "private text"},
    }
    r = TestClient(responder.app).post(
        "/alertmanager", json={"alerts": [alert]}, headers={"Authorization": "Bearer wh"}
    )
    assert r.json() == {"handled": 1}
    assert "page handled alert=DrillX" in caplog.text
    assert "private text" not in caplog.text


def test_llm_confidence_cannot_forge_log_lines(monkeypatch, caplog):  # type: ignore[no-untyped-def]
    monkeypatch.setenv("ONCALL_WEBHOOK_TOKEN", "wh")
    monkeypatch.setattr(responder, "gather", lambda alert, http: Evidence(alert=alert))
    monkeypatch.setattr(responder, "safe_diagnose", lambda ev: {"confidence": "high\nERROR fake line"})
    caplog.set_level(20, logger="oncall")
    alert = {"status": "firing", "labels": {"alertname": "DrillY"}}
    TestClient(responder.app).post(
        "/alertmanager", json={"alerts": [alert]}, headers={"Authorization": "Bearer wh"}
    )
    line = next(r.getMessage() for r in caplog.records if "page handled" in r.getMessage())
    assert "\n" not in line and "confidence=high ERROR fake line" in line
