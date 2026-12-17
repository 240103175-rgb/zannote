# Exact commands referenced by AGENTS.md. Agents and humans use the same entry points.
API := apps/api
WEB := apps/web
.PHONY: setup dev lint test contract e2e evals security load ci

setup:
	cd $(API) && uv sync
	cd $(WEB) && npm ci
	pre-commit install || true

# In a GitHub Codespace the browser reaches only the forwarded web port, so the stack runs with the
# same-origin /api proxy (.devcontainer/compose.codespaces.yml); locally web :3000 calls api :8000.
dev:
ifdef CODESPACES
	bash .devcontainer/start.sh
else
	docker compose up --build
endif

lint:
	cd $(API) && uv run ruff check app tests migrations && uv run ruff format --check app tests && uv run mypy app
	cd $(API) && uv run vulture app --min-confidence 80
	cd $(WEB) && npm run lint && npm run typecheck

test:
	cd $(API) && uv run pytest -q --cov=app --cov-report=term-missing:skip-covered
	cd $(WEB) && npm test

contract:  ## regenerate + verify: code -> openapi.yaml -> TS client (CI runs with CHECK=1)
ifeq ($(CHECK),1)
	cd $(API) && uv run python scripts/openapi.py --check
	cd $(WEB) && npm run check:api
else
	cd $(API) && uv run python scripts/openapi.py --write
	cd $(WEB) && npm run gen:api
endif

e2e:
	cd $(WEB) && npx playwright test

evals:
	cd $(API) && uv run python -m evals.run --min-grounding 0.95 --min-citation-accuracy 0.9
	cd $(API) && uv run python -m evals.review_run
	cd $(API) && uv run python -m evals.studio_run

security:
	gitleaks detect --source . --redact --no-banner
	semgrep scan --config p/owasp-top-ten --config p/python --config p/typescript --error
	trivy fs --severity CRITICAL,HIGH --exit-code 1 --ignore-unfixed .

load:  ## make load TIER=10k TARGET=https://dev.zannote.kz
	cd load-testing && ./run.sh $(TIER) $(TARGET)

ci: lint test contract
