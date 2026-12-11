# Data model — ZanNote (PostgreSQL 16 + pgvector)

```mermaid
erDiagram
  app_user ||--o{ notebook_member : has
  notebook ||--o{ notebook_member : has
  notebook ||--o{ source : contains
  source ||--o{ chunk : split_into
  notebook ||--o{ question : asked_in
  question ||--|| answer : produces
  answer ||--o{ citation : cites
  chunk ||--o{ citation : cited_by
  app_user ||--o| subscription : pays
  notebook ||--o{ share_link : exposes
```

| Table | Key columns | Notes |
|---|---|---|
| `app_user` | `id uuid pk`, `email citext unique`, `google_sub unique`, `display_name`, `locale (ru/kk)`, `telegram_chat_id null` | no password storage |
| `notebook` | `id`, `owner_id fk`, `title`, `created_at`, `deleted_at null` | soft delete |
| `notebook_member` | `(notebook_id, user_id) pk`, `role enum(owner, editor, viewer)` | RBAC source of truth |
| `share_link` | `id`, `notebook_id`, `token unique (32B urlsafe)`, `role`, `expires_at`, `revoked_at` | |
| `source` | `id`, `notebook_id`, `kind enum(adilet, pdf, docx, text, url)`, `uri`, `title`, `status enum(queued, processing, ready, failed, failed_retryable)`, `content_sha256`, `raw_text`, `chunk_count`, `error null` | unique `(notebook_id, content_sha256)` dedups |
| `chunk` | `id`, `source_id`, `notebook_id` (denormalised for filtered vector search), `ord int`, `path text` (e.g. `Статья 52 > п.1 > пп.3`), `text`, `tsv tsvector generated`, `embedding vector(768)`, `char_start`, `char_end` | HNSW index on embedding (`vector_cosine_ops`), GIN on `tsv`, btree `(source_id, ord)` |
| `question` | `id`, `notebook_id`, `user_id`, `text`, `lang`, `created_at`, `channel enum(web, telegram)` | |
| `answer` | `id`, `question_id unique`, `status enum(ok, insufficient_context, llm_unavailable)`, `sentences jsonb`, `model`, `prompt_tokens`, `completion_tokens`, `latency_ms`, `public_slug null` | public slug = growth loop page |
| `citation` | `answer_id`, `sentence_idx`, `chunk_id`, `score` | pk `(answer_id, sentence_idx, chunk_id)` |
| `subscription` | `user_id pk`, `plan enum(free, pro, team)`, `polar_subscription_id`, `status`, `current_period_end` | |
| `usage_counter` | `(user_id, period yyyymm) pk`, `questions int` | quota |
| `webhook_event` | `(provider, event_id) pk`, `received_at`, `payload_sha256` | idempotency |

## Invariants (checked by the `zannote-invariants` custom skill + tests)
1. Every `citation.chunk_id` belongs to a `source` in the same notebook as the question.
2. An `answer` with `status=ok` has ≥ 1 citation per sentence.
3. A `viewer` can never create `question` rows that mutate shared state other than their own question history (viewers *can* ask; they cannot add/delete sources).
4. `usage_counter.questions` ≤ plan quota at insert time (enforced in the same transaction, `SELECT … FOR UPDATE`).
5. `webhook_event` insert happens in the same transaction as the side effect.

## Migration policy
Alembic, forward-only, run as a Helm `pre-upgrade` Job. Expand/contract pattern
(add nullable → backfill job → enforce → drop in a later release).
