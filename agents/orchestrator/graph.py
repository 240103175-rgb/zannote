"""Explicit multi-agent execution graph (Graph Engineering, course part 1).

The graph is data: nodes + conditional edges. `next_node()` is a pure function of the
current node, the node's outcome and the run budget, so every transition is unit-tested and
replayable from the persisted run log.

    intake ──reject/clarify──▶ reply_user (END)
      │approve
      ▼
     pm ─▶ eng_review ─▶ [reproduce (bugs only)] ─▶ dev ─▶ qa ──fail & budget──▶ dev
                                                          │ └─budget exhausted─▶ escalate (END)
                                                          │pass
                                                          ▼
                                                     deploy_dev ─▶ await_approval ─▶ promote_prod
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum


class Node(StrEnum):
    intake = "intake"
    reply_user = "reply_user"
    pm = "pm"
    eng_review = "eng_review"
    reproduce = "reproduce"
    dev = "dev"
    qa = "qa"
    escalate = "escalate"
    deploy_dev = "deploy_dev"
    await_approval = "await_approval"
    promote_prod = "promote_prod"
    done = "done"


class Outcome(StrEnum):
    approve = "approve"
    reject = "reject"
    clarify = "clarify"
    ok = "ok"
    fail = "fail"
    approved = "approved"
    declined = "declined"


TERMINAL = {Node.reply_user, Node.escalate, Node.done}


@dataclass(frozen=True)
class Budget:
    max_dev_iterations: int = 4
    max_tokens: int = 400_000
    max_cost_usd: float = 3.00


@dataclass
class Spend:
    dev_iterations: int = 0
    tokens: int = 0
    cost_usd: float = 0.0

    def exhausted(self, b: Budget) -> str | None:
        if self.dev_iterations >= b.max_dev_iterations:
            return "max_dev_iterations"
        if self.tokens >= b.max_tokens:
            return "max_tokens"
        if self.cost_usd >= b.max_cost_usd:
            return "max_cost_usd"
        return None


# (node, outcome) -> next node. Bugs take the TDD branch after eng review.
EDGES: dict[tuple[Node, Outcome], Node] = {
    (Node.intake, Outcome.approve): Node.pm,
    (Node.intake, Outcome.reject): Node.reply_user,
    (Node.intake, Outcome.clarify): Node.reply_user,
    (Node.pm, Outcome.ok): Node.eng_review,
    (Node.eng_review, Outcome.ok): Node.dev,
    (Node.eng_review, Outcome.fail): Node.pm,  # architect sends the spec back
    (Node.reproduce, Outcome.ok): Node.dev,  # a red test exists for the right reason
    (Node.dev, Outcome.ok): Node.qa,
    (Node.qa, Outcome.ok): Node.deploy_dev,
    (Node.qa, Outcome.fail): Node.dev,
    (Node.deploy_dev, Outcome.ok): Node.await_approval,
    (Node.await_approval, Outcome.approved): Node.promote_prod,
    (Node.await_approval, Outcome.declined): Node.done,
    (Node.promote_prod, Outcome.ok): Node.done,
}
# Once QA has passed, the verified build may still be deployed even if the budget is spent.
BUDGET_EXEMPT = {
    (Node.qa, Outcome.ok),
    (Node.deploy_dev, Outcome.ok),
    (Node.await_approval, Outcome.approved),
    (Node.await_approval, Outcome.declined),
    (Node.promote_prod, Outcome.ok),
}


def next_node(node: Node, outcome: Outcome, *, kind: str, spend: Spend, budget: Budget) -> Node:
    """Conditional edges of the delivery graph. Anything unexpected goes to a human."""
    if spend.exhausted(budget) and (node, outcome) not in BUDGET_EXEMPT:
        return Node.escalate
    if (node, outcome) == (Node.eng_review, Outcome.ok) and kind == "bug":
        return Node.reproduce
    return EDGES.get((node, outcome), Node.escalate)


MERMAID = """flowchart LR
  intake[1. Intake and necessity validator] -->|reject / clarify| reply_user[Ask or push back]
  intake -->|approve| pm[2. PM and spec agent]
  pm --> eng_review[3. Architect / eng review]
  eng_review -->|bug| reproduce[3b. TDD: failing regression test]
  eng_review -->|feature| dev[4. Dev agent in isolated worktree]
  reproduce --> dev
  dev --> qa[5. QA + red-team security agent]
  qa -->|fail and budget left| dev
  qa -->|budget exhausted| escalate[Escalate to human]
  qa -->|all checks pass| deploy_dev[6. Auto-deploy to dev + PR evidence]
  deploy_dev --> await_approval{Human approval gate}
  await_approval -->|approved| promote_prod[7. Promote to prod]
"""
