"""Deterministic state-graph runner with persisted state, budgets and phone notifications."""

from __future__ import annotations

import time
import traceback
from collections.abc import Callable
from typing import Any

from orchestrator import nodes
from orchestrator.graph import TERMINAL, Budget, Node, Outcome, Spend, next_node
from orchestrator.nodes import Ctx
from orchestrator.store import Run, Store

Notifier = Callable[[Run, str], None]
NodeFn = Callable[[Ctx, Run], tuple[Outcome, dict[str, Any]]]

NODE_FUNCS: dict[Node, NodeFn] = {
    Node.intake: nodes.intake,
    Node.pm: nodes.pm,
    Node.eng_review: nodes.eng_review,
    Node.reproduce: nodes.reproduce,
    Node.dev: nodes.dev,
    Node.qa: nodes.qa,
    Node.deploy_dev: nodes.deploy_dev,
    Node.promote_prod: nodes.promote_prod,
}

MESSAGES: dict[Node, Callable[[Run], str]] = {
    Node.reply_user: lambda r: f"🤔 {r.context.get('reply')}",
    Node.pm: lambda r: f"✅ Принято: #{r.issue} «{r.title}». Пишу спецификацию.",
    Node.dev: lambda r: f"🛠 Разработка, итерация {r.dev_iterations + 1}.",
    Node.qa: lambda r: "🧪 Тесты, контракт и red-team проверка…",
    Node.escalate: lambda r: (
        f"🚨 Нужен человек: #{r.issue}. Причина: {r.context.get('escalation')}."
        f" Потрачено ${r.cost_usd:.2f}, {r.tokens:,} токенов."
    ),
    Node.await_approval: lambda r: (
        f"🚀 Готово на dev: {r.preview_url}\nPR: {r.pr_url}\n"
        f"Проверки: {r.context.get('qa_report', {}).get('gates')}\n"
        f"Итераций: {r.dev_iterations}, токенов: {r.tokens:,}, стоимость: ${r.cost_usd:.2f}\n"
        f"Ответьте /approve {r.id} чтобы выкатить в prod."
    ),
    Node.done: lambda r: f"🎉 #{r.issue} в production." if r.status == "shipped" else "Закрыто.",
}


class Runner:
    def __init__(self, store: Store, ctx: Ctx, budget: Budget, notify: Notifier) -> None:
        self.store, self.ctx, self.budget, self.notify = store, ctx, budget, notify

    def start(self, request: str, source: str, chat_id: int | None = None) -> Run:
        run = self.store.create("feature", request[:70], source, {"request": request, "chat_id": chat_id})
        return self.drive(run)

    def approve(self, run_id: str, approved: bool) -> Run:
        run = self.store.load(run_id)
        if run.node != Node.await_approval:
            raise ValueError(f"run {run_id} is at {run.node}, not awaiting approval")
        outcome = Outcome.approved if approved else Outcome.declined
        self.store.event(run.id, Node.await_approval, outcome, time.time(), 0, 0.0, {})
        run.node = next_node(
            Node.await_approval, outcome, kind=run.kind, spend=self._spend(run), budget=self.budget
        )
        run.status = "running"
        return self.drive(run)

    def _spend(self, run: Run) -> Spend:
        return Spend(run.dev_iterations, run.tokens, run.cost_usd)

    def drive(self, run: Run) -> Run:
        while True:
            node = Node(run.node)
            if node in TERMINAL:
                run.status = {
                    Node.done: run.status if run.status == "shipped" else "closed",
                    Node.escalate: "escalated",
                    Node.reply_user: "replied",
                }[node]
                if node == Node.escalate and run.issue:
                    self.ctx.gh.label(run.issue, "needs-human")
                self.store.save(run)
                self.notify(run, MESSAGES[node](run))
                return run
            if node == Node.await_approval:
                run.status = "awaiting_approval"
                self.store.save(run)
                self.notify(run, MESSAGES[node](run))
                return run  # durable pause: resumed by /approve from the phone
            if node in MESSAGES:
                self.notify(run, MESSAGES[node](run))
            run = self._step(run, node)

    def _step(self, run: Run, node: Node) -> Run:
        started, tokens0, cost0 = time.time(), run.tokens, run.cost_usd
        try:
            outcome, detail = NODE_FUNCS[node](self.ctx, run)
        except Exception as exc:  # a crashing node must never lose the run
            outcome, detail = Outcome.fail, {"error": repr(exc), "tb": traceback.format_exc()[-2000:]}
        self.store.event(run.id, node, outcome, started, run.tokens - tokens0, run.cost_usd - cost0, detail)
        spend = self._spend(run)
        nxt = next_node(node, outcome, kind=run.kind, spend=spend, budget=self.budget)
        if nxt == Node.escalate:
            run.context["escalation"] = spend.exhausted(self.budget) or f"{node} → {outcome}"
        if node == Node.promote_prod and outcome == Outcome.ok:
            run.status = "shipped"
        run.node = nxt
        self.store.save(run)
        return run
