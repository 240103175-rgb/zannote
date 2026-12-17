# Supply Chain Risk Report — `api`

**Scanned:** `apps/api`  
**Manifests read:** `pyproject.toml`, `uv.lock`  
**Scanned at:** 2026-12-17T14:25:36+00:00  
**Direct dependencies:** 37 (PyPI 37)

## Summary

- Advisory status was established for 0 of 37 dependencies; the rest could not be checked.
- 66 transitive packages were resolved but **could not be checked**: OSV was unreachable.
- 0 of 37 dependencies carry at least one finding, 0 of which reach production.
- Weakest coverage: **Known advisories**, established for 0 of 37; the Coverage section lists every criterion.

## Production dependencies

27 dependencies are declared as runtime dependencies and ship in the built artifact. Advisory status is given for every one, clean or not.

| Dependency | Version | Advisories | Other findings |
|---|---|---|---|
| `alembic` | 1.20.1 | not established — OSV did not answer for this package | — |
| `arq` | 0.28.0 | not established — OSV did not answer for this package | — |
| `asyncpg` | 0.32.0 | not established — OSV did not answer for this package | — |
| `fastapi` | 0.167.0 | not established — OSV did not answer for this package | — |
| `fpdf2` | 2.9.0 | not established — OSV did not answer for this package | — |
| `httpx` | 0.29.0 | not established — OSV did not answer for this package | — |
| `opentelemetry-api` | 1.46.1 | not established — OSV did not answer for this package | — |
| `opentelemetry-exporter-otlp-proto-grpc` | 1.46.1 | not established — OSV did not answer for this package | — |
| `opentelemetry-instrumentation-fastapi` | 0.67b1 | not established — OSV did not answer for this package | — |
| `opentelemetry-instrumentation-httpx` | 0.67b1 | not established — OSV did not answer for this package | — |
| `opentelemetry-instrumentation-redis` | 0.67b1 | not established — OSV did not answer for this package | — |
| `opentelemetry-instrumentation-sqlalchemy` | 0.67b1 | not established — OSV did not answer for this package | — |
| `opentelemetry-sdk` | 1.46.1 | not established — OSV did not answer for this package | — |
| `pdfplumber` | 0.11.11 | not established — OSV did not answer for this package | — |
| `pgvector` | 0.5.1 | not established — OSV did not answer for this package | — |
| `prometheus-client` | 0.26.0 | not established — OSV did not answer for this package | — |
| `pydantic` | 2.14.4 | not established — OSV did not answer for this package | — |
| `pydantic-settings` | 2.16.4 | not established — OSV did not answer for this package | — |
| `pyjwt` | 2.15.1 | not established — OSV did not answer for this package | — |
| `python-docx` | 1.2.0 | not established — OSV did not answer for this package | — |
| `python-multipart` | 0.0.34 | not established — OSV did not answer for this package | — |
| `redis` | 5.3.1 | not established — OSV did not answer for this package | — |
| `selectolax` | 1.0.2 | not established — OSV did not answer for this package | — |
| `sqlalchemy` | 2.1.10 | not established — OSV did not answer for this package | — |
| `sse-starlette` | 3.7.1 | not established — OSV did not answer for this package | — |
| `structlog` | 26.1.0 | not established — OSV did not answer for this package | — |
| `uvicorn` | 0.56.0 | not established — OSV did not answer for this package | — |

## Findings

No dependency was flagged on these criteria.

## Upstream repository and CI hygiene — OpenSSF Scorecard

These criteria describe each dependency's own repository, not the audited
project. Remediation, where any exists, is upstream.

No criterion in this tier was assessable for any dependency.

## Transitive advisories

66 packages beyond the direct set are resolved by `uv.lock`, but none was checked: OSV was unreachable.

## Informational

Measured, not flagged.

- **Publish provenance**: not determinable for any dependency in this project.
- **Security policy published**: not determinable for any dependency in this project.
- **Download volume**: not determinable for any dependency in this project.

## Coverage

What was and was not measured, per criterion.

| Criterion | Tier | Assessed | Flagged | Not assessable |
|---|---|---|---|---|
| Known advisories | A | 0/37 | 0 | 37 |
| Deprecated or yanked | A | 37/37 | 0 | 0 |
| Repository archived | A | 0/37 | 0 | 37 |
| Maintenance activity | A | 0/37 | 0 | 37 |
| Publisher concentration | B | 0/37 | 0 | 37 |
| Install-time script execution | B | 0/37 | 0 | 37 |
| Dangerous CI workflow | scorecard | 0/37 | 0 | 37 |
| CI token permissions | scorecard | 0/37 | 0 | 37 |
| Checked-in binaries | scorecard | 0/37 | 0 | 37 |
| Changes reviewed by a second person | scorecard | 0/37 | 0 | 37 |
| Publish provenance | info | 0/37 | 0 | 37 |
| Security policy published | info | 0/37 | 0 | 37 |
| Download volume | info | 0/37 | 0 | 37 |

## Not assessable

**Known advisories**

- 37 dependencies — OSV did not answer for this package: `alembic`, `arq`, `asyncpg`, `fastapi`, `fpdf2`, `httpx` and 31 more

**Repository archived**

- 35 dependencies — the GitHub API did not answer: `alembic`, `arq`, `fastapi`, `fpdf2`, `httpx`, `mypy` and 29 more
- 2 dependencies — no source repository could be resolved for this package: `asyncpg`, `pytest-cov`

**Checked-in binaries**

- 35 dependencies — the GitHub API did not answer: `alembic`, `arq`, `fastapi`, `fpdf2`, `httpx`, `mypy` and 29 more
- 2 dependencies — no source repository to score: `asyncpg`, `pytest-cov`

**Changes reviewed by a second person**

- 35 dependencies — the GitHub API did not answer: `alembic`, `arq`, `fastapi`, `fpdf2`, `httpx`, `mypy` and 29 more
- 2 dependencies — no source repository to score: `asyncpg`, `pytest-cov`

**Dangerous CI workflow**

- 35 dependencies — the GitHub API did not answer: `alembic`, `arq`, `fastapi`, `fpdf2`, `httpx`, `mypy` and 29 more
- 2 dependencies — no source repository to score: `asyncpg`, `pytest-cov`

**Download volume**

- 37 dependencies — PyPI's download counters are disabled and return -1: `alembic`, `arq`, `asyncpg`, `fastapi`, `fpdf2`, `httpx` and 31 more

**Install-time script execution**

- 37 dependencies — install-time execution depends on whether a wheel or an sdist is installed, which this collector does not determine: `alembic`, `arq`, `asyncpg`, `fastapi`, `fpdf2`, `httpx` and 31 more

**Publish provenance**

- 37 dependencies — PyPI publish attestations are not read by this collector: `alembic`, `arq`, `asyncpg`, `fastapi`, `fpdf2`, `httpx` and 31 more

**Publisher concentration**

- 37 dependencies — PyPI publishes no upload ACL, so who can publish this package is not observable: `alembic`, `arq`, `asyncpg`, `fastapi`, `fpdf2`, `httpx` and 31 more

**Security policy published**

- 35 dependencies — the GitHub API did not answer: `alembic`, `arq`, `fastapi`, `fpdf2`, `httpx`, `mypy` and 29 more
- 2 dependencies — no source repository could be resolved for this package: `asyncpg`, `pytest-cov`

**Maintenance activity**

- 35 dependencies — the GitHub API did not answer: `alembic`, `arq`, `fastapi`, `fpdf2`, `httpx`, `mypy` and 29 more
- 2 dependencies — no source repository could be resolved for this package: `asyncpg`, `pytest-cov`

**CI token permissions**

- 35 dependencies — the GitHub API did not answer: `alembic`, `arq`, `fastapi`, `fpdf2`, `httpx`, `mypy` and 29 more
- 2 dependencies — no source repository to score: `asyncpg`, `pytest-cov`

## Method and caveats

- OSV was unreachable (request failed: <urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>); advisory coverage is zero.
- OSV was unreachable for the transitive sweep (request failed: <urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>); transitive advisory coverage is zero.
- Repository-level criteria (archived, maintenance activity, security policy, and the Scorecard checks) describe the source repository rather than the package. 35 dependencies resolve to 30 distinct repositories, so one repository can appear as several findings. Shared: github.com/open-telemetry/opentelemetry-python, github.com/open-telemetry/opentelemetry-python-contrib
- Optional tooling detected: npm. Not installed, so not used: bundler-audit, cargo-audit, osv-scanner, pip-audit.
- Direct dependencies only. Advisories attach to the package that ships the affected code, so an umbrella package can look clean while its components are not — rails 5.0.0 reports 0 advisories where actionpack 5.0.0 reports 10. Transitive dependencies were not examined: OSV was unreachable.
- HTTP sources: 37 fetched, 37 served from cache (oldest 0.0h old), 0 refetched as stale, 0 unavailable offline, 39 errors.
