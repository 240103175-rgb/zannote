"""The one place where a review's counters are computed (#364).

Every screen that shows a number about a review (the notebook tab, the studio, the contracts
list, exports) reads `ReviewStats` from the API instead of counting findings itself. Before,
the heading counted clause conflicts, the filters counted all findings including missing
provisions, and the studio counted severities in the browser: three units under one word.

Units:
- clause: a numbered clause of the contract (`clause_total`); each gets one clause finding.
- missing: a provision the contract lacks; a finding with no clause.
- finding: clause findings + missing findings.
- issue: a finding that needs the user's decision: a risk severity or a missing provision.
- unverified: a finding whose legal basis is not established: the model could not judge the
  clause (severity "verify") or the user marked it "verify with a lawyer" (#404).
"""

from __future__ import annotations

from typing import Any

RISKS = ("critical", "high", "medium", "low")
SEVERITIES = ("critical", "high", "medium", "low", "verify", "info", "none")
DECISIONS = ("open", "accepted", "edited", "dismissed", "deferred", "verify")


def effective_severity(kind: str, verdict: str, severity: str | None) -> str:
    """The stored severity, or the one the verdict implies (same rule as the studio colours)."""
    if severity is not None and severity in SEVERITIES:
        return severity
    if kind == "missing":
        return "medium"
    if verdict == "conflict":
        return "high"
    return {"compliant": "none", "unchecked": "verify"}.get(verdict, "info")


def _value(x: Any) -> str:
    return str(getattr(x, "value", x))


def tally(c: dict[str, Any], f: Any) -> None:
    """Fold one finding (ORM object or row with kind, verdict, severity, decision) in."""
    kind, verdict = _value(f.kind), _value(f.verdict)
    decision = _value(f.decision or "open")
    sev = effective_severity(kind, verdict, f.severity)
    if kind == "missing":
        c["missing"] = c.get("missing", 0) + 1
    else:
        c[verdict] = c.get(verdict, 0) + 1
    by_sev, by_dec = c.setdefault("sev", {}), c.setdefault("dec", {})
    by_sev[sev] = by_sev.get(sev, 0) + 1
    by_dec[decision] = by_dec.get(decision, 0) + 1
    if sev == "verify" or decision == "verify":
        c["unverified"] = c.get("unverified", 0) + 1
    if sev in RISKS or kind == "missing":
        c["issues"] = c.get("issues", 0) + 1
        if decision != "open":
            c["issues_decided"] = c.get("issues_decided", 0) + 1


def stats(c: dict[str, Any], clause_total: int) -> dict[str, Any]:
    """The counters every screen shows, from one tally."""
    conflict, compliant = c.get("conflict", 0), c.get("compliant", 0)
    not_covered, unchecked = c.get("not_covered", 0), c.get("unchecked", 0)
    clause_findings = conflict + compliant + not_covered + unchecked
    missing = c.get("missing", 0)
    issues, decided = c.get("issues", 0), c.get("issues_decided", 0)
    dec = c.get("dec", {})
    return {
        "clauses": max(clause_total, clause_findings),
        "clauses_checked": clause_findings - unchecked,
        "clauses_conflict": conflict,
        "clauses_compliant": compliant,
        "clauses_not_covered": not_covered,
        "clauses_unchecked": unchecked,
        "missing": missing,
        "findings": clause_findings + missing,
        "issues": issues,
        "issues_decided": decided,
        "issues_open": issues - decided,
        "critical": c.get("sev", {}).get("critical", 0),
        "unverified": c.get("unverified", 0),
        "by_severity": {s: c.get("sev", {}).get(s, 0) for s in SEVERITIES},
        "by_decision": {d: dec.get(d, 0) for d in DECISIONS},
    }
