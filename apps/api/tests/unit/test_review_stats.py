"""#364: one rule for every review counter; units never mix."""

from types import SimpleNamespace as F

from app.services import review_stats as rs


def _tally(*items: F) -> dict:
    c: dict = {}
    for f in items:
        rs.tally(c, f)
    return c


def test_clauses_findings_and_issues_are_separate_units() -> None:
    c = _tally(
        F(kind="clause", verdict="conflict", severity="critical", decision="open"),
        F(kind="clause", verdict="conflict", severity=None, decision="accepted"),
        F(kind="clause", verdict="compliant", severity=None, decision="open"),
        F(kind="clause", verdict="not_covered", severity="info", decision="open"),
        F(kind="clause", verdict="unchecked", severity=None, decision="open"),
        F(kind="missing", verdict="conflict", severity="medium", decision="dismissed"),
        F(kind="missing", verdict="conflict", severity="medium", decision="open"),
    )
    s = rs.stats(c, clause_total=5)
    assert s["clauses"] == 5 and s["clauses_checked"] == 4
    assert s["clauses_conflict"] == 2 and s["clauses_compliant"] == 1
    assert s["clauses_not_covered"] == 1 and s["clauses_unchecked"] == 1
    assert s["missing"] == 2 and s["findings"] == 7
    # issues = the two clause conflicts (critical, implied high) + the two missing provisions
    assert s["issues"] == 4 and s["issues_decided"] == 2 and s["issues_open"] == 2
    assert s["critical"] == 1
    assert s["by_severity"]["high"] == 1 and s["by_severity"]["medium"] == 2
    assert sum(s["by_decision"].values()) == s["findings"]


def test_a_conflict_the_model_rated_low_is_still_an_issue_but_info_is_not() -> None:
    s = rs.stats(
        _tally(
            F(kind="clause", verdict="conflict", severity="low", decision="open"),
            F(kind="clause", verdict="not_covered", severity="info", decision="open"),
        ),
        clause_total=2,
    )
    assert s["issues"] == 1 and s["clauses_conflict"] == 1


def test_an_empty_review_counts_its_clauses_only() -> None:
    s = rs.stats({}, clause_total=3)
    assert s["clauses"] == 3 and s["findings"] == 0 and s["issues"] == 0
