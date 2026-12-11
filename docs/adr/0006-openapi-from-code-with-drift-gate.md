# ADR-0006: OpenAPI 3.1 is generated from code and committed; CI blocks drift
Status: accepted · 2026-12-11

**Decision.** FastAPI/Pydantic models are the authoring surface. `scripts/openapi.py --write`
renders `docs/specs/openapi.yaml` (committed, reviewed in PRs); the web client types are
generated from that file. CI fails if the code ≠ the committed spec, the TS types ≠ the spec, or
the ORM models ≠ the migrations (`zannote-contract-drift` skill).

**Consequences.** The spec can't silently rot, and API changes show up as a readable YAML
diff in every PR.
