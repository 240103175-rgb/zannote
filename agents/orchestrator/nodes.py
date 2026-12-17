"""Graph node implementations. Each returns (Outcome, detail) and records spend on the run.

Prompts reference repo files instead of pasting context: the harness (AGENTS.md, specs, ADRs,
skills) is the context-engineering layer, so prompts stay short and stable.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from orchestrator.graph import Outcome
from orchestrator.store import Run
from orchestrator.tools import Agent, AgentResult, Git, GitHub, parse_json_block, sh

LABELS = {"feature": ["feature", "ai-agent"], "bug": ["bug", "ai-agent"]}
QA_GATES = ["make lint", "make test", "make contract CHECK=1"]


@dataclass
class Ctx:
    repo: Path
    agent: Agent
    git: Git
    gh: GitHub
    dev_url: str = "https://dev.zannote.kz"
    cheap_model: str = "haiku"
    strong_model: str = "sonnet"


def _spend(run: Run, r: AgentResult) -> None:
    run.tokens += r.tokens
    run.cost_usd = round(run.cost_usd + r.cost_usd, 4)


def slug(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return (s or "task")[:40]


# 1. Intake & necessity validator ---------------------------------------------------------------
INTAKE_PROMPT = """You are the necessity validator for ZanNote (read docs/specs/PRD.md and
docs/product/cusdev-synthesis.md). A teammate sent this request from their phone:

<request>{request}</request>

Decide BEFORE any dev tokens are spent:
- "approve" only if it serves the ICP and the core workflow, is small enough for one PR,
  and is unambiguous.
- "clarify" if a reasonable engineer would need to ask one question first (ask it).
- "reject" if out of scope/low value per PRD §4 cuts (say why in one sentence).
Return ONLY a ```json block: {{"decision": "approve|clarify|reject", "kind": "feature|bug",
"title": "<imperative, <70 chars>", "reason": "...", "question": "<or empty>",
"acceptance": ["Given/When/Then", ...]}}"""


def intake(ctx: Ctx, run: Run) -> tuple[Outcome, dict[str, Any]]:
    r = ctx.agent.run(
        INTAKE_PROMPT.format(request=run.context["request"]),
        ctx.repo,
        tools="Read,Grep,Glob",
        max_turns=6,
        model=ctx.cheap_model,
    )
    _spend(run, r)
    d = parse_json_block(r.text)
    decision = d.get("decision", "clarify")
    if decision != "approve":
        run.context["reply"] = d.get("question") or d.get("reason") or "Уточните запрос."
        return (Outcome.reject if decision == "reject" else Outcome.clarify), d
    run.kind = d.get("kind", "feature")
    run.title = d.get("title", run.title)
    run.context["acceptance"] = d.get("acceptance", [])
    labels = [*LABELS[run.kind], *(["phone-triggered"] if run.source == "phone" else [])]
    body = (
        f"**Source:** {run.source}\n\n**Request:** {run.context['request']}\n\n"
        "**Acceptance criteria**\n"
        + "\n".join(f"- [ ] {a}" for a in run.context["acceptance"])
        + f"\n\n_Orchestrator run `{run.id}`_"
    )
    run.issue = ctx.gh.create_issue(run.title, body, labels)
    run.branch = f"{'fix' if run.kind == 'bug' else 'feat'}/{run.issue}-{slug(run.title)}"
    return Outcome.approve, d


# 2. PM & spec agent ------------------------------------------------------------------------------
PM_PROMPT = """Issue #{issue}: {title}. Acceptance: {acceptance}.
Write/extend the spec: create docs/specs/features/{issue}-{slug}.md (problem, user story,
Gherkin acceptance criteria, API changes, data changes, out of scope). If the API changes,
edit the FastAPI schemas/routes signature ONLY in the spec file as a proposal. Commit with
message "spec: {title}\\n\\nRefs #{issue}". Do not write implementation code."""


def pm(ctx: Ctx, run: Run) -> tuple[Outcome, dict[str, Any]]:
    wt = ctx.git.worktree(run.branch or "")
    r = ctx.agent.run(
        PM_PROMPT.format(
            issue=run.issue, title=run.title, slug=slug(run.title), acceptance=run.context.get("acceptance")
        ),
        wt,
        tools="Read,Write,Edit,Grep,Glob,Bash(git add:*),Bash(git commit:*)",
        max_turns=15,
        model=ctx.cheap_model,
    )
    _spend(run, r)
    return (Outcome.ok if r.ok else Outcome.fail), {"summary": r.text[-800:]}


# 3. Architect / eng review ---------------------------------------------------------------------
REVIEW_PROMPT = """Act as the architect. Use the gstack /plan-eng-review approach and our
`zannote-invariants` skill. Review docs/specs/features/{issue}-*.md against
docs/specs/ARCHITECTURE.md, DATA_MODEL.md invariants and docs/adr/. Check data flow, failure
modes, migrations (forward-only), security (IDOR, quotas), and test plan.
Return ONLY ```json {{"verdict": "ok|fail", "notes": ["..."], "files_to_touch": ["..."]}}"""


def eng_review(ctx: Ctx, run: Run) -> tuple[Outcome, dict[str, Any]]:
    wt = ctx.git.worktree(run.branch or "")
    r = ctx.agent.run(
        REVIEW_PROMPT.format(issue=run.issue),
        wt,
        tools="Read,Grep,Glob",
        max_turns=12,
        model=ctx.strong_model,
    )
    _spend(run, r)
    d = parse_json_block(r.text)
    run.context["review_notes"] = d.get("notes", [])
    return (Outcome.ok if d.get("verdict") == "ok" else Outcome.fail), d


# 3b. TDD reproduce (bugs) ------------------------------------------------------------------------
REPRO_PROMPT = """Bug #{issue}: {title}. Write ONE failing regression test that reproduces it
(apps/api/tests/... or apps/web/src/**/*.test.ts). Do NOT fix the bug. Commit with
"test: reproduce #{issue}\\n\\nRefs #{issue}". Print the test node id as ```json {{"test": "..."}}"""


def reproduce(ctx: Ctx, run: Run) -> tuple[Outcome, dict[str, Any]]:
    wt = ctx.git.worktree(run.branch or "")
    r = ctx.agent.run(
        REPRO_PROMPT.format(issue=run.issue, title=run.title),
        wt,
        tools="Read,Write,Edit,Grep,Glob,Bash(git add:*),Bash(git commit:*)",
        max_turns=20,
        model=ctx.strong_model,
    )
    _spend(run, r)
    test = parse_json_block(r.text).get("test", "")
    res = sh(f"uv run pytest -q {test}", wt / "apps" / "api") if test else None
    # The proof we need is a RED test: it must fail before the fix.
    red = res is not None and not res.ok and "failed" in res.out
    run.context["repro_test"] = test
    return (Outcome.ok if red else Outcome.fail), {"test": test, "red": red}


# 4. Dev agent ----------------------------------------------------------------------------------
DEV_PROMPT = """Implement issue #{issue}: {title}.
Spec: docs/specs/features/{issue}-*.md. Review notes: {notes}.
{qa_feedback}
Rules: follow AGENTS.md; update openapi via `make contract` if the API changed; add/extend
unit + integration tests; for UI changes add a Playwright test. {tdd}
Before finishing run `make lint test contract CHECK=1` and fix until green.
Commit with "<type>: <summary>\\n\\nRefs #{issue}". Never push."""


def install_deps(wt: Path) -> None:
    """A fresh worktree has no node_modules; `uv run` installs the Python side by itself."""
    web = wt / "apps" / "web"
    if not (web / "node_modules").exists():
        r = sh("npm ci", web, timeout=900)
        if not r.ok:
            raise RuntimeError(f"npm ci failed: {r.out[-500:]}")


def dev(ctx: Ctx, run: Run) -> tuple[Outcome, dict[str, Any]]:
    wt = ctx.git.worktree(run.branch or "")
    install_deps(wt)
    run.dev_iterations += 1
    feedback = run.context.get("qa_feedback", "")
    tdd = f"The regression test {run.context.get('repro_test')} must turn green." if run.kind == "bug" else ""
    r = ctx.agent.run(
        DEV_PROMPT.format(
            issue=run.issue,
            title=run.title,
            notes=run.context.get("review_notes"),
            qa_feedback=f"QA failed last time:\n{feedback}" if feedback else "",
            tdd=tdd,
        ),
        wt,
        tools="Read,Write,Edit,Grep,Glob,Bash(make:*),Bash(uv:*),Bash(npm:*),Bash(npx:*),"
        "Bash(git add:*),Bash(git commit:*),Bash(git diff:*),Bash(git status:*)",
        max_turns=60,
        model=ctx.strong_model,
    )
    _spend(run, r)
    return (Outcome.ok if r.ok else Outcome.fail), {
        "iteration": run.dev_iterations,
        "diff": ctx.git.diff_stat(wt),
    }


# 5. QA & red-team ------------------------------------------------------------------------------
REDTEAM_PROMPT = """You are the adversarial red-team QA subagent. Use the `zannote-redteam`
skill. Review `git diff origin/main...HEAD` for: IDOR / broken auth (membership checks via
require_role), SQL injection, XSS, SSRF, race conditions (quota, webhooks), rate-limit
bypass, secrets in code, and broken invariants from docs/specs/DATA_MODEL.md.
Return ONLY ```json {{"findings": [{{"severity": "high|medium|low", "issue": "...", "file": "..."}}]}}"""


def qa(ctx: Ctx, run: Run) -> tuple[Outcome, dict[str, Any]]:
    wt = ctx.git.worktree(run.branch or "")
    gates = {cmd: sh(cmd, wt, timeout=1800) for cmd in QA_GATES}
    if run.kind == "bug" and run.context.get("repro_test"):
        gates["repro green"] = sh(f"uv run pytest -q {run.context['repro_test']}", wt / "apps" / "api")
    r = ctx.agent.run(
        REDTEAM_PROMPT, wt, tools="Read,Grep,Glob,Bash(git diff:*)", max_turns=15, model=ctx.strong_model
    )
    _spend(run, r)
    findings = parse_json_block(r.text).get("findings", [])
    high = [f for f in findings if f.get("severity") == "high"]
    failed = [k for k, v in gates.items() if not v.ok]
    report = {"gates": {k: ("pass" if v.ok else "FAIL") for k, v in gates.items()}, "redteam": findings}
    run.context["qa_report"] = report
    if failed or high:
        run.context["qa_feedback"] = "\n".join(
            [f"{k}:\n{gates[k].out[-2500:]}" for k in failed] + [f"SECURITY: {f}" for f in high]
        )
        return Outcome.fail, report
    run.context.pop("qa_feedback", None)
    return Outcome.ok, report


# 6. Deploy to dev + PR evidence ----------------------------------------------------------------
def _pr_body(run: Run) -> str:
    rep = run.context.get("qa_report", {})
    gates = "\n".join(f"| `{k}` | {v} |" for k, v in rep.get("gates", {}).items())
    red = rep.get("redteam") or []
    return f"""Closes #{run.issue}

## Spec
`docs/specs/features/{run.issue}-{slug(run.title)}.md`

## Automated proof
| Gate | Result |
|---|---|
{gates}

## Red-team security review
{len(red)} findings (0 high). {"; ".join(f"{f.get('severity')}: {f.get('issue')}" for f in red) or "none"}

## Run evidence
- Orchestrator run `{run.id}`, dev iterations: {run.dev_iterations}
- Tokens: {run.tokens:,}, cost: ${run.cost_usd:.2f}
- Preview: {ctx_dev_url(run)}
"""


def ctx_dev_url(run: Run) -> str:
    return str(run.preview_url or "(deploying)")


def deploy_dev(ctx: Ctx, run: Run) -> tuple[Outcome, dict[str, Any]]:
    wt = ctx.git.worktree(run.branch or "")
    push = ctx.git.push(wt, run.branch or "")
    if not push.ok:
        return Outcome.fail, {"push": push.out}
    run.preview_url = ctx.dev_url
    labels = [*LABELS[run.kind], *(["phone-triggered"] if run.source == "phone" else [])]
    run.pr_url = ctx.gh.open_pr(wt, run.branch or "", run.title, _pr_body(run), labels)
    deploy = ctx.gh.dispatch_dev_deploy(run.branch or "")
    return (Outcome.ok if deploy.ok else Outcome.fail), {"pr": run.pr_url, "deploy": deploy.out[-1500:]}


# 7. Promote to prod (only after the human approval gate) ---------------------------------------
def promote_prod(ctx: Ctx, run: Run) -> tuple[Outcome, dict[str, Any]]:
    res = ctx.gh.merge(run.branch or "")  # merge to main -> Argo CD syncs prod (canary)
    ctx.git.remove(run.branch or "")
    return (Outcome.ok if res.ok else Outcome.fail), {"merge": res.out[-500:]}
