"""Static + SQL checks for ZanNote domain invariants (see SKILL.md)."""

from __future__ import annotations

import argparse
import ast
import asyncio
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
ROUTES = ROOT / "apps" / "api" / "app" / "api" / "routes"
GUARDED_PARAMS = {"notebook_id", "answer_id", "chunk_id", "source_id"}
OWNERSHIP_CALLS = {"require_role", "_answer_for_owner", "_trashed_for_owner"}


def _calls(fn: ast.AST) -> set[str]:
    names = set()
    for node in ast.walk(fn):
        if isinstance(node, ast.Call):
            f = node.func
            names.add(f.id if isinstance(f, ast.Name) else getattr(f, "attr", ""))
    return names


def static_check() -> list[str]:
    problems = []
    for path in sorted(ROUTES.glob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for fn in ast.walk(tree):
            if not isinstance(fn, ast.AsyncFunctionDef):
                continue
            params = {a.arg for a in fn.args.args}
            if params & GUARDED_PARAMS and not (_calls(fn) & OWNERSHIP_CALLS):
                if any(isinstance(d, ast.Call) and getattr(d.func, "attr", "") in {"get", "post", "patch", "delete"}
                       for d in fn.decorator_list):
                    problems.append(f"I3/I7: {path.name}:{fn.lineno} {fn.name} has {params & GUARDED_PARAMS} but no ownership check")
    qa = (ROOT / "apps/api/app/services/qa.py").read_text(encoding="utf-8")
    if "AnswerStatus.ok" in qa and "validate_citations" not in qa:
        problems.append("I2: qa.py sets AnswerStatus.ok without validate_citations")
    quota = (ROOT / "apps/api/app/services/quota.py").read_text(encoding="utf-8")
    if "with_for_update" not in quota:
        problems.append("I4: consume_question is not locked with SELECT ... FOR UPDATE")
    return problems


SQL_CHECKS = {
    "I1 citation outside question notebook": """
        SELECT count(*) FROM citation c JOIN answer a ON a.id = c.answer_id
        JOIN question q ON q.id = a.question_id JOIN chunk ch ON ch.id = c.chunk_id
        WHERE ch.notebook_id <> q.notebook_id""",
    "I2 ok answer sentence without citation": """
        SELECT count(*) FROM answer a, jsonb_array_elements(a.sentences) WITH ORDINALITY s(v, i)
        WHERE a.status = 'ok' AND NOT EXISTS (
          SELECT 1 FROM citation c WHERE c.answer_id = a.id AND c.sentence_idx = s.i - 1)""",
    "I4 usage above pro ceiling": "SELECT count(*) FROM usage_counter WHERE questions > 5000",
}


async def sql_check() -> list[str]:
    import asyncpg

    dsn = os.environ["ZN_DATABASE_URL"].replace("+asyncpg", "")
    conn = await asyncpg.connect(dsn)
    try:
        await conn.execute("SET TRANSACTION READ ONLY")
        out = []
        for name, q in SQL_CHECKS.items():
            n = await conn.fetchval(q)
            if n:
                out.append(f"{name}: {n} rows")
        return out
    finally:
        await conn.close()


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--static", action="store_true")
    p.add_argument("--sql", action="store_true")
    a = p.parse_args()
    problems = static_check() if a.static or not a.sql else []
    if a.sql:
        problems += asyncio.run(sql_check())
    for pr in problems:
        print(f"BROKEN {pr}")
    print("invariants: OK" if not problems else f"invariants: {len(problems)} broken")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
