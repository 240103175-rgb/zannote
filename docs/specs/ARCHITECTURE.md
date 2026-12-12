# Architecture — ZanNote

## 1. System context
```mermaid
flowchart LR
  U[User browser] -->|HTTPS| CF[Cloudflare WAF/DDoS]
  TG[Telegram app] --> TGAPI[Telegram Bot API]
  CF --> ING[ingress-nginx on k3s]
  TGAPI -->|webhook| ING
  ING -->|app.zannote.kz| WEB[web: Next.js]
  ING -->|api.zannote.kz| API[api: FastAPI]
  ING -->|dev.zannote.kz| DEVNS[dev namespace]
  ING -->|obs.zannote.kz + basic-auth/OAuth| GRAF[Grafana]
  WEB --> API
  API --> PGB[PgBouncer] --> PG[(CloudNativePG Postgres 16 + pgvector)]
  API --> REDIS[(Redis: cache, rate-limit, arq queue)]
  WORKER[worker: arq] --> REDIS
  WORKER --> PGB
  API --> GEM[Gemini API]
  WORKER --> GEM
  WORKER --> ADILET[adilet.zan.kz]
  API --> GOOG[Google OAuth]
  API --> POLAR[Polar payments + webhooks]
  API --> TGAPI
  API & WEB & WORKER -->|OTLP| OTEL[OTel Collector]
  OTEL --> TEMPO[Tempo] & LOKI[Loki] & PROM[Prometheus/Mimir]
  PROM --> AM[Alertmanager] --> ONCALL[AI On-Call Responder] --> TGAPI
```

## 2. Request flow: ask a question (the core workflow)
1. `POST /v1/notebooks/{id}/questions` → API checks RBAC (owner/editor/viewer) and quota (Redis token bucket).
2. Query embedding via Gemini `gemini-embedding-001 (768-dim via outputDimensionality)` (cached in Redis by sha256(query)).
3. Hybrid retrieval in **one SQL round-trip**: pgvector HNSW cosine top-40 ∪ Postgres
   `tsvector` (`simple` config, ru+kk tokens) top-40 → Reciprocal Rank Fusion → top-8 chunks.
4. If best fused score < threshold → `200 {status: "insufficient_context"}` (no LLM call).
5. Prompt Gemini with numbered chunks; model must output JSON
   `{sentences:[{text, chunk_ids:[...]}]}` (structured output).
6. **Citation validator**: drops sentences citing unknown chunk ids, rejects answers
   that mention an article number not present in cited chunks; if > 30 % dropped → refuse.
7. Persist `answer` + `citations`, stream to client via SSE.

## 3. Ingestion flow (async, never on the HTTP thread)
`POST /v1/notebooks/{id}/sources` → row `source(status=queued)` → arq job:
fetch (adilet / upload in object storage) → parse (pdfplumber / python-docx / HTML) →
**structure-aware chunker** (regex grammar for `Статья N.`, `N-бап.`, `пункт`, `тармақ`) →
batch embed (100/req, with backoff) → bulk insert → `status=ready`. Progress via SSE.

## 3b. Contract review flow (async, ADR-0007)
`POST /v1/notebooks/{id}/reviews {source_id}` → editor role + review quota → row
`contract_review(status=queued)` → 202 → arq job `review`: split the contract into clauses
(`services/clauses.py`, exact offsets, max 60) → batch embed clauses → per clause hybrid search
over the notebook **excluding the contract** → no relevant norm ⇒ `not_covered` (no LLM call) →
otherwise structured Gemini judge per clause (concurrency 4, same retry/breaker) → citation
validator (ADR-0005) → `clause_finding` rows; `clause_done` is committed every 3 clauses and the
UI polls `GET …/reviews/{id}` for the progress bar. Metrics: `zn_reviews_total{status}`,
`zn_review_findings_total{verdict}`, `zn_review_duration_seconds`.

## 3c. Built-in law library (ADR-0008)
A system notebook (`is_library`) holds the main codes; `hybrid_search` always searches
`notebook_id = ANY([own, *library])`. arq cron `library` (02:00 Almaty + worker start) fetches the
official text of each code, compares the SHA-256 with the stored text and re-ingests only on
change. `GET /v1/library` feeds the «Законы РК уже внутри» panel.

## 4. Resilience for external APIs (`app/core/resilience.py`)
| Integration | Timeout | Retries (exp backoff + full jitter) | Breaker | Degradation |
|---|---|---|---|---|
| Gemini generate | 25 s | 2 | 5 fails / 30 s open | `503 llm_unavailable` + retrieved passages only |
| Gemini embed | 10 s | 3 | 5 / 30 s | ingestion job re-queued with delay |
| adilet.zan.kz | 15 s | 3 | 3 / 60 s | source `status=failed_retryable` |
| Google OAuth | 5 s | 1 | — | login error page |
| Polar API | 8 s | 2 | 5 / 60 s | checkout button disabled, webhook still processed |
| Telegram API | 5 s | 3 | 10 / 30 s | message dropped to DLQ (Redis stream) |

Webhooks (Polar, Telegram) verify signatures/secret tokens and are idempotent via
`webhook_event(provider, event_id)` unique constraint.

## 5. Deployment topology
- Yandex Managed Service for Kubernetes in the kz1 region (ADR-0003): node pools `system`, `apps` (cluster autoscaler) and preemptible `loadgen` for load tests.
- Namespaces: `zannote-prod`, `zannote-dev`, `observability`, `cnpg-system`, `ingress-nginx`, `cert-manager`.
- Images in Yandex Container Registry (`cr.yandexcloud.kz`), scanned by Trivy, deployed by Argo CD (GitOps) with Argo Rollouts canary for `api`.
- Detailed infra: `docs/infra/` and `infra/README.md`.

## 6. Agent/dev architecture
See `docs/agents/ORCHESTRATOR.md` (state graph), `docs/agents/SKILLS_INVENTORY.md`.
