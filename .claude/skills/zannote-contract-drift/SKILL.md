---
name: zannote-contract-drift
description: OpenAPI-to-frontend contract drift auditor. Use when an API route, Pydantic schema, DB model or migration changes, when the frontend calls the API, or when CI's contract gate fails. Verifies code ⇄ docs/specs/openapi.yaml ⇄ generated TS client ⇄ Alembic head ⇄ acceptance tests stay in sync and tells you the exact command to fix drift.
---

# Contract drift auditor (zero-drift gate)

`docs/specs/openapi.yaml` is the single source of truth between `apps/api` and `apps/web`.
Drift is any of: spec ≠ FastAPI code, TS client ≠ spec, ORM models ≠ migrations, a frontend call
that bypasses the generated client, or an endpoint without an acceptance test.

## Workflow
1. Run the auditor from repo root: `bash .claude/skills/zannote-contract-drift/scripts/drift.sh`
2. For each failing check, apply the fix in the table — never hand-edit generated files.
3. Re-run until all checks print `OK`, then commit spec + generated client in the **same** commit
   as the code change (`Refs #<issue>`).

| Check | Fails when | Fix |
|---|---|---|
| D1 spec ⇄ code | `scripts/openapi.py --check` differs | `make contract` |
| D2 client ⇄ spec | `src/lib/api/schema.d.ts` stale | `cd apps/web && npm run gen:api` |
| D3 models ⇄ migrations | `alembic check` finds pending ops | `uv run alembic revision --autogenerate -m "<what>"`, review it is forward-only |
| D4 raw fetch | `fetch(` to the API outside `src/lib/api/` or SSR public page | use `api.GET/POST` from `@/lib/api/client` |
| D5 untested operation | an `operationId` not referenced by any test | add an integration test in `apps/api/tests/integration/` |

## Breaking-change rules
- Removing/renaming a field or endpoint = breaking: add the new one, deprecate the old one
  (`deprecated: true`), migrate the web client, remove in a later PR.
- Enum values can only be appended.
- Making an optional request field required is breaking.
