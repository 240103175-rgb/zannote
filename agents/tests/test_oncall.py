import httpx
import pytest
import respx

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
