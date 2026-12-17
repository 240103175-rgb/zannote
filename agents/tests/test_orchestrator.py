from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import pytest

from orchestrator import runner as runner_mod
from orchestrator.finops import render, summarize
from orchestrator.graph import Budget, Node, Outcome, Spend, next_node
from orchestrator.nodes import Ctx
from orchestrator.runner import Runner
from orchestrator.store import Run, Store
from orchestrator.tools import parse_json_block

B = Budget(max_dev_iterations=3, max_tokens=1000, max_cost_usd=1.0)


def nn(node: Node, outcome: Outcome, kind: str = "feature", spend: Spend | None = None) -> Node:
    return next_node(node, outcome, kind=kind, spend=spend or Spend(), budget=B)


def test_happy_path_edges() -> None:
    assert nn(Node.intake, Outcome.approve) == Node.pm
    assert nn(Node.pm, Outcome.ok) == Node.eng_review
    assert nn(Node.eng_review, Outcome.ok) == Node.dev
    assert nn(Node.dev, Outcome.ok) == Node.qa
    assert nn(Node.qa, Outcome.ok) == Node.deploy_dev
    assert nn(Node.deploy_dev, Outcome.ok) == Node.await_approval
    assert nn(Node.await_approval, Outcome.approved) == Node.promote_prod
    assert nn(Node.promote_prod, Outcome.ok) == Node.done


def test_intake_pushback_and_bug_tdd_branch() -> None:
    assert nn(Node.intake, Outcome.reject) == Node.reply_user
    assert nn(Node.intake, Outcome.clarify) == Node.reply_user
    assert nn(Node.eng_review, Outcome.ok, kind="bug") == Node.reproduce
    assert nn(Node.eng_review, Outcome.fail) == Node.pm


def test_qa_fail_loops_until_budget_then_escalates() -> None:
    assert nn(Node.qa, Outcome.fail, spend=Spend(dev_iterations=1)) == Node.dev
    assert nn(Node.qa, Outcome.fail, spend=Spend(dev_iterations=3)) == Node.escalate
    assert nn(Node.dev, Outcome.ok, spend=Spend(cost_usd=1.5)) == Node.escalate
    assert nn(Node.dev, Outcome.ok, spend=Spend(tokens=5000)) == Node.escalate
    # once QA passed, spending the last dollar must not block deploying the verified build
    assert nn(Node.qa, Outcome.ok, spend=Spend(cost_usd=1.5)) == Node.deploy_dev


def test_unknown_transition_goes_to_human() -> None:
    assert nn(Node.deploy_dev, Outcome.fail) == Node.escalate


class FakeGH:
    def __init__(self) -> None:
        self.labels: list[tuple[int, str]] = []

    def label(self, issue: int, label: str) -> None:
        self.labels.append((issue, label))


def make_runner(tmp_path: Path, script: dict[Node, list[Outcome]]) -> tuple[Runner, list[str]]:
    sent: list[str] = []

    def fake(node: Node) -> Any:
        def fn(ctx: Ctx, run: Run) -> tuple[Outcome, dict[str, Any]]:
            out = script[node].pop(0)
            run.tokens += 100
            run.cost_usd += 0.1
            if node == Node.intake and out == Outcome.approve:
                run.issue = 42
            if node == Node.dev:
                run.dev_iterations += 1
            if node == Node.deploy_dev:
                run.preview_url, run.pr_url = "https://dev.zannote.kz", "https://github.com/x/pull/1"
            return out, {}

        return fn

    for node in script:
        runner_mod.NODE_FUNCS[node] = fake(node)
    ctx = Ctx(repo=tmp_path, agent=None, git=None, gh=FakeGH())  # type: ignore[arg-type]
    r = Runner(Store(tmp_path / "s.db"), ctx, B, lambda run, msg: sent.append(msg))
    return r, sent


@pytest.fixture(autouse=True)
def restore_nodes() -> Any:
    saved = dict(runner_mod.NODE_FUNCS)
    yield
    runner_mod.NODE_FUNCS.clear()
    runner_mod.NODE_FUNCS.update(saved)


def test_runner_pauses_for_approval_then_ships(tmp_path: Path) -> None:
    r, sent = make_runner(
        tmp_path,
        {
            Node.intake: [Outcome.approve],
            Node.pm: [Outcome.ok],
            Node.eng_review: [Outcome.ok],
            Node.dev: [Outcome.ok, Outcome.ok],
            Node.qa: [Outcome.fail, Outcome.ok],
            Node.deploy_dev: [Outcome.ok],
            Node.promote_prod: [Outcome.ok],
        },
    )
    run = r.start("Добавь экспорт в PDF", "phone", chat_id=1)
    assert run.status == "awaiting_approval" and run.dev_iterations == 2
    assert "dev.zannote.kz" in sent[-1] and "/approve" in sent[-1]
    reloaded = r.store.load(run.id)  # durable: survives process restart
    shipped = r.approve(reloaded.id, approved=True)
    assert shipped.status == "shipped"
    nodes = [e["node"] for e in r.store.events(run.id)]
    assert nodes == [
        "intake",
        "pm",
        "eng_review",
        "dev",
        "qa",
        "dev",
        "qa",
        "deploy_dev",
        "await_approval",
        "promote_prod",
    ]


def test_runner_escalates_and_labels_issue(tmp_path: Path) -> None:
    r, sent = make_runner(
        tmp_path,
        {
            Node.intake: [Outcome.approve],
            Node.pm: [Outcome.ok],
            Node.eng_review: [Outcome.ok],
            Node.dev: [Outcome.ok] * 3,
            Node.qa: [Outcome.fail] * 3,
        },
    )
    run = r.start("x", "cli")
    assert run.status == "escalated"
    assert run.context["escalation"] == "max_dev_iterations"
    assert r.ctx.gh.labels == [(42, "needs-human")]  # type: ignore[attr-defined]
    assert "Нужен человек" in sent[-1]


def test_rejected_request_spends_no_dev_tokens(tmp_path: Path) -> None:
    def intake(ctx: Ctx, run: Run) -> tuple[Outcome, dict[str, Any]]:
        run.context["reply"] = "Это вне скоупа: мы не генерируем договоры."
        return Outcome.reject, {}

    r, sent = make_runner(tmp_path, {})
    runner_mod.NODE_FUNCS[Node.intake] = intake
    run = r.start("Сгенерируй договор аренды", "phone")
    assert run.status == "replied" and run.dev_iterations == 0
    assert "вне скоупа" in sent[-1]


def test_crashing_node_is_recorded_not_lost(tmp_path: Path) -> None:
    def boom(ctx: Ctx, run: Run) -> tuple[Outcome, dict[str, Any]]:
        raise RuntimeError("network")

    r, _ = make_runner(tmp_path, {Node.intake: [Outcome.approve]})
    runner_mod.NODE_FUNCS[Node.pm] = boom
    run = r.start("x", "cli")
    ev = r.store.events(run.id)
    assert run.status == "escalated" and ev[-1]["outcome"] == "fail" and "network" in ev[-1]["detail"]


def test_finops_dollars_per_shipped_feature() -> None:
    runs = [
        {
            "id": "a",
            "issue": 1,
            "source": "phone",
            "status": "shipped",
            "dev_iterations": 2,
            "tokens": 1000,
            "cost_usd": 1.2,
        },
        {
            "id": "b",
            "issue": 2,
            "source": "cli",
            "status": "escalated",
            "dev_iterations": 4,
            "tokens": 3000,
            "cost_usd": 2.8,
        },
    ]
    events = [
        {"node": "qa", "outcome": "fail", "cost_usd": 0.5},
        {"node": "qa", "outcome": "ok", "cost_usd": 0.5},
    ]
    s = summarize(runs, events)
    assert s["usd_per_shipped_feature"] == 4.0
    assert s["node_failure_rate"]["qa"] == 0.5
    assert "$/shipped feature: 4.0" in render(s, runs)


def test_parse_json_block() -> None:
    assert parse_json_block('blah ```json {"decision": "approve"} ``` end') == {"decision": "approve"}
    assert parse_json_block("no json") == {}


def test_store_works_from_the_bots_background_thread(tmp_path: Path) -> None:
    """The phone bot opens the store in the main thread and runs each task in another one."""
    store = Store(tmp_path / "s.db")
    with ThreadPoolExecutor(1) as pool:
        run = pool.submit(store.create, "feature", "t", "phone", {"chat_id": 1}).result()
    assert store.load(run.id).title == "t"
