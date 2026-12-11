"""Ship work through labeled GitHub issues and PRs (the course's "no issue = no count" rule).

    python scripts/ship.py bootstrap          # once, on the empty repo: labels, issues 1..N, initial commit, branch protection
    python scripts/ship.py ship 3 4           # branch + commit (Refs #3 #4) + push + PR (Closes #3, Closes #4)
    python scripts/ship.py status             # which issues still have unshipped paths

Requires: git, gh (authenticated as YOU, so commits and PRs are attributed to the person who did the work).
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
PLAN = yaml.safe_load((ROOT / "scripts/issues.yaml").read_text(encoding="utf-8"))["issues"]
LABELS = yaml.safe_load((ROOT / ".github/labels.yml").read_text(encoding="utf-8"))


def run(*args: str, check: bool = True) -> str:
    p = subprocess.run(args, cwd=ROOT, capture_output=True, text=True)
    if check and p.returncode != 0:
        sys.exit(f"$ {' '.join(args)}\n{p.stdout}{p.stderr}")
    return p.stdout.strip()


def run_env(env: dict[str, str], *args: str) -> str:
    p = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, env=env)
    if p.returncode != 0:
        sys.exit(f"$ {' '.join(args)}\n{p.stdout}{p.stderr}")
    return p.stdout.strip()


def pathspec(issue: dict) -> list[str]:
    return [*issue["paths"], *[f":(exclude){x}" for x in issue.get("exclude", [])]]


def bootstrap() -> None:
    repo = run("gh", "repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner")
    for label in LABELS:
        run("gh", "label", "create", label["name"], "--color", label["color"],
            "--description", label["description"], "--force")
    existing = json.loads(run("gh", "issue", "list", "--state", "all", "--limit", "200", "--json", "number"))
    if existing:
        sys.exit("Repo already has issues; bootstrap only runs on a fresh repo.")
    for issue in PLAN:
        body = (f"**Owner role:** {issue['owner']}\n\n**Scope (paths):** "
                + ", ".join(f"`{p}`" for p in issue["paths"])
                + "\n\n**Done when:** CI green on the PR; artifacts in scope are reviewed by one teammate.")
        url = run("gh", "issue", "create", "--title", issue["title"], "--body", body,
                  *[a for label in issue["labels"] for a in ("--label", label)])
        n = int(re.search(r"/issues/(\d+)", url).group(1))  # type: ignore[union-attr]
        if n != issue["n"]:
            sys.exit(f"Issue numbering drifted: expected #{issue['n']}, got #{n}")
        print(f"#{n} {issue['title']}")
    # initial commit: only .gitignore, on top of whatever main already has (e.g. a GitHub README),
    # built in a temporary index so the working tree is untouched
    run("git", "fetch", "origin", check=False)
    has_main = subprocess.run(["git", "rev-parse", "--verify", "-q", "origin/main"], cwd=ROOT,
                              capture_output=True).returncode == 0
    index = ROOT / ".git" / "ship-index"
    env = {**os.environ, "GIT_INDEX_FILE": str(index)}
    run_env(env, "git", "read-tree", *(["origin/main"] if has_main else ["--empty"]))
    run_env(env, "git", "add", "--", ".gitignore")
    tree = run_env(env, "git", "write-tree")
    index.unlink(missing_ok=True)
    parent = ["-p", "origin/main"] if has_main else []
    commit = run("git", "commit-tree", tree, *parent, "-m", "chore: initialize repository\n\nRefs #2")
    run("git", "push", "origin", f"{commit}:refs/heads/main")
    protection = {"required_status_checks": None, "enforce_admins": False,
                  "required_pull_request_reviews": {"required_approving_review_count": 0},
                  "restrictions": None}
    subprocess.run(["gh", "api", "-X", "PUT", f"repos/{repo}/branches/main/protection", "--input", "-"],
                   input=json.dumps(protection), text=True, cwd=ROOT, check=False)
    print("Bootstrap done: labels, issues, main protected (PRs required).")


def ship(numbers: list[int]) -> None:
    issues = [i for i in PLAN if i["n"] in numbers]
    if len(issues) != len(numbers):
        sys.exit("Unknown issue number")
    first = issues[0]
    kind = "feat" if "feature" in first["labels"] else "chore"
    branch = f"{kind}/{first['n']}-" + re.sub(r"[^a-z0-9]+", "-", first["title"].lower())[:40].strip("-")
    run("git", "fetch", "origin", "main")
    # Build the commit in a temporary index on top of origin/main: the working tree and the
    # current branch are never touched, so unshipped files stay where they are.
    index = ROOT / ".git" / "ship-index"
    env = {**os.environ, "GIT_INDEX_FILE": str(index)}
    run_env(env, "git", "read-tree", "origin/main")
    for issue in issues:
        run_env(env, "git", "add", "--", *pathspec(issue))
    if not run_env(env, "git", "diff", "--cached", "--name-only", "origin/main"):
        index.unlink(missing_ok=True)
        sys.exit("Nothing to commit for these issues (already shipped?)")
    refs = " ".join(f"#{i['n']}" for i in issues)
    title = first["title"]
    subject = title if len(title) <= 64 else title[:64].rsplit(" ", 1)[0].rstrip(",:;")
    tree = run_env(env, "git", "write-tree")
    commit = run("git", "commit-tree", tree, "-p", "origin/main", "-m", f"{kind}: {subject}\n\nRefs {refs}")
    index.unlink(missing_ok=True)
    run("git", "push", "--force", "origin", f"{commit}:refs/heads/{branch}")
    closes = "\n".join(f"Closes #{i['n']}" for i in issues)
    labels = sorted({label for i in issues for label in i["labels"]})
    body = (f"{closes}\n\n## What\n{title}\n\n## Evidence\n- CI: see checks on this PR\n"
            f"- Files: `git diff --stat origin/main...{branch}`\n")
    url = run("gh", "pr", "create", "--base", "main", "--head", branch, "--title", title, "--body", body,
              *[a for label in labels for a in ("--label", label)])
    print(url)


def status() -> None:
    run("git", "fetch", "origin", "main", check=False)
    tracked = set(run("git", "ls-tree", "-r", "--name-only", "origin/main", check=False).splitlines())
    for issue in PLAN:
        files = run("git", "ls-files", "--others", "--cached", "--exclude-standard", "--", *pathspec(issue)).splitlines()
        pending = [f for f in files if f not in tracked]
        print(f"#{issue['n']:>2} [{issue['owner']:>9}] {'✓ shipped' if not pending else f'{len(pending)} files pending'}  {issue['title'][:70]}")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "status"
    if cmd == "bootstrap":
        bootstrap()
    elif cmd == "ship":
        ship([int(x) for x in sys.argv[2:]])
    else:
        status()
