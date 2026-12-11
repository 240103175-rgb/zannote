# RAG evals

`make evals` runs `apps/api/evals/run.py`: it creates a notebook from the corpus, asks every
question in `golden.jsonl` through the real API stack (Postgres + pgvector + FTS + validator), and
gates CI on grounding, citation accuracy, refusals and hallucinated article numbers.

- **CI (offline, deterministic):** `ZN_LLM_MODE=fake`, the hashing-trick embedder and the extractive
  fake model. It measures the retrieval and validation code, not the LLM.
- **Before any prompt/model change (`--live`):** same script with Gemini, run by the orchestrator's
  QA node when `apps/api/app/services/answering.py` or `integrations/gemini.py` change.

## Gates
| Metric | Gate |
|---|---|
| grounding_rate (sentences with ≥1 citation) | ≥ 0.95 |
| citation_accuracy (first citation is the expected article) | ≥ 0.90 |
| refusal_accuracy (out-of-corpus questions refused) | ≥ 0.75 |
| hallucinated_article_numbers | = 0 |

## Baseline (offline, 2026-12-11, fixture corpus, 12 answerable + 4 unanswerable)
| Metric | Value |
|---|---|
| retrieval_hit_rate | 0.917 |
| citation_accuracy | 0.917 |
| grounding_rate | 1.00 |
| refusal_accuracy | 0.75 |
| false_refusal_rate | 0.083 |
| hallucinated_article_numbers | 0 |

### What the baseline taught us
1. "Можно ли уволить сотрудника, пока он на больничном?" was **refused** offline: the fixture says
   «временной нетрудоспособности», the user says «больничный». Lexical/hashing retrieval cannot
   bridge colloquial ↔ legal vocabulary; this is exactly what semantic embeddings are for. Action:
   keep this question in the golden set as the canary for the live eval, and consider a small
   synonym map (больничный → временная нетрудоспособность) for FTS. Track in an issue.
2. "Какой штраф за превышение скорости?" was **answered** from Статья 77 because «превышать»
   matched. Action: raise `ZN_MIN_SIMILARITY` for FTS-only hits or require ≥2 matching stems.
