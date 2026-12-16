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
  notebook ||--o{ contract_review : checks
  source ||--o{ contract_review : reviewed_as_contract
  contract_review ||--o{ clause_finding : has
  app_user ||--o{ saved_article : keeps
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
| `usage_counter` | `(user_id, period yyyymm) pk`, `questions int`, `reviews int` | quota |
| `contract_review` | `id`, `notebook_id`, `source_id` (the contract), `user_id`, `status enum(queued, running, done, failed)`, `clause_total`, `clause_done`, `truncated`, `model`, `prompt_tokens`, `completion_tokens`, `error null`, `created_at`, `finished_at null` | btree `(notebook_id, created_at)`; progress drives the UI bar |
| `clause_finding` | `id`, `review_id`, `ord`, `path` (e.g. `2. Рабочее время > п. 2.1`), `clause_text`, `char_start`, `char_end`, `verdict enum(conflict, compliant, not_covered, unchecked)`, `explanation jsonb` (same validated shape as `answer.sentences`), `quote null`, `suggestion null` (compliant rewrite, conflict only — #263), `decision null` (`accepted` / `dismissed`; null = open), `note null`, `decided_at null` (the user's call and private note — #273; editors change them, viewers read them) | unique `(review_id, ord)`; offsets index the contract's `raw_text` |
| `site_setting` | `key` (`landing`, `plans`), `value jsonb`, `updated_by null`, `updated_at` | admin-edited texts and plan price/limits (#265); a missing key = code defaults |
| `library_law` | `slug`, `title null`, `summary null`, `url null`, `content_sha256 null`, `hidden`, `created_at` | admin overrides of the built-in law catalog and laws the admin added (#265) |
| `saved_article` | `id`, `user_id fk (cascade)`, `law_slug`, `law_title`, `path`, `ord`, `excerpt`, `note null`, `created_at`, `updated_at null` | law articles a user keeps (#294); title/path/excerpt are copied from the library on the server, never sent by the client; unique `(user_id, law_slug, path)`, btree `(user_id, created_at)` |
| `webhook_event` | `(provider, event_id) pk`, `received_at`, `payload_sha256` | idempotency |

## Invariants (checked by the `zannote-invariants` custom skill + tests)
1. Every `citation.chunk_id` belongs to a `source` in the same notebook as the question.
2. An `answer` with `status=ok` has ≥ 1 citation per sentence.
3. A `viewer` can never create `question` rows that mutate shared state other than their own question history (viewers *can* ask; they cannot add/delete sources).
4. `usage_counter.questions` ≤ plan quota at insert time (enforced in the same transaction, `SELECT … FOR UPDATE`).
5. `webhook_event` insert happens in the same transaction as the side effect.
6. A `clause_finding` with verdict `conflict` or `compliant` has ≥ 1 validated citation, and its citations never point to chunks of the reviewed contract (`source_id` is excluded from retrieval).
7. `usage_counter.reviews` ≤ plan quota at insert time (same `SELECT … FOR UPDATE` as questions).

## Migration policy
Alembic, forward-only, run as a Helm `pre-upgrade` Job. Expand/contract pattern
(add nullable → backfill job → enforce → drop in a later release).
