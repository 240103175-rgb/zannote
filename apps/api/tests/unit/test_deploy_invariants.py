"""Deploy-config invariants that only show up under load (found by the local 1K tier)."""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]


def test_api_keepalive_outlives_ingress_upstream_keepalive() -> None:
    """If uvicorn closes idle connections before ingress-nginx stops reusing them, the proxy
    sends requests into dead sockets: sporadic 502s that no unit test or smoke run catches."""
    docker = (ROOT / "apps/api/Dockerfile").read_text(encoding="utf-8")
    m = re.search(r'"--timeout-keep-alive",\s*"(\d+)"', docker)
    assert m, "api CMD must set --timeout-keep-alive (uvicorn's default 5 s is below nginx's)"
    ingress = (ROOT / "infra/platform/ingress-nginx.values.yaml").read_text(encoding="utf-8")
    n = re.search(r'upstream-keepalive-timeout:\s*"(\d+)"', ingress)
    assert n, "pin upstream-keepalive-timeout in ingress-nginx values"
    assert int(m.group(1)) > int(n.group(1))


def test_terraform_sizing_profiles_are_committed_and_declared() -> None:
    """`*.tfvars` is git-ignored (real IDs), so a profile can silently stay local-only and a
    fresh clone fails `terraform plan -var-file=profiles/grant.tfvars` (issue #97)."""
    tf = ROOT / "infra/terraform"
    grant = tf / "profiles/grant.tfvars"
    assert grant.is_file(), "profiles/grant.tfvars must be committed (see .gitignore exception)"
    declared = set(
        re.findall(r'^variable\s+"(\w+)"', (tf / "variables.tf").read_text("utf-8"), re.M)
    )
    used = set(re.findall(r"^(\w+)\s*=", grant.read_text("utf-8"), re.M))
    assert used <= declared, f"undeclared variables in grant.tfvars: {sorted(used - declared)}"
