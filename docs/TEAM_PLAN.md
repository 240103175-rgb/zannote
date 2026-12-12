# Team plan — 11 → 17 December (hard cutoff 17.12 23:59, Almaty time)

Commits after the cutoff do not count, so the internal deadline is **17.12 18:00**.

## Roles (each person ships their own issues from their own GitHub account)
| Role | Person | Issues they ship (`python scripts/ship.py ship <n>`) | Must be able to explain at Q&A |
|---|---|---|---|
| Product & Growth | | #1, #18 + all CusDev/outreach/funnel evidence | ICP, the 15 interviews, kill criteria, which proofs of willingness to pay you have, unit economics, the 3 iteration cycles |
| AI & Agent Systems | | #7, #8, #9, #10, #14 | the graph and its edges, budgets, why Claude Code runs in worktrees, the phone-triggered run end to end, the custom skills, evals, the on-call responder's read-only guarantee |
| Full-Stack & API | | #2, #3+#4 (one PR), #5, #6 | the RAG pipeline (chunker → hybrid search → RRF → validator), why a hard citation gate, the OpenAPI drift gate, resilience (timeouts/retries/breaker), webhook idempotency, IDOR guard |
| Platform, SRE & Load | | #11, #12, #13, #15, #16, #17 | why Yandex kz1 (the .kz rule), Terraform state and OIDC, Helm probes/HPA/PDB/canary, OTel trace path, SLO burn-rate alerts, load-test math (Little's Law) and the bottlenecks you found |

Everyone does at least 3 of the 15 interviews and at least 1 iteration cycle.

## Day by day
| Day | Product | AI/Agents | Full-stack | SRE |
|---|---|---|---|---|
| **Thu 11** | Create the repo; run `ship.py bootstrap`; start outreach (Message A to 40 people); book interviews | Install skills, run gstack (with Product); ship #7 #8 #9 #10 | Ship #2, #3+#4, #5, #6 | Yandex Cloud account, buy the .kz domain (ps.kz), state bucket, `terraform apply`; ship #11 |
| **Fri 12** | 5 interviews; gstack outputs committed; landing live | Telegram devbot on a laptop/VM; first phone-triggered run on dev | Google OAuth + Polar sandbox keys in Lockbox; fix whatever dev shows | `bootstrap.sh`; ship #12 #13 #15; TLS A+ (SSL Labs screenshot) |
| **Sat 13** | 5 interviews; concierge pilot with 5 users; 60 more DMs | 2nd phone run (a bug → TDD loop) | Iteration cycle #1 (< 24 h) | Load tiers 1K, 5K, 10K; first bottleneck fix |
| **Sun 14** | 5+ interviews; synthesis draft; first real users from outreach | FinOps report from real runs; on-call responder deployed (#14) | Iteration cycle #2 | Tiers 25K, 50K; game day scenario 1 |
| **Mon 15** | 20 external users target; funnel screenshot; LOIs/deposits | 3rd phone run; evals with live Gemini | Iteration cycle #3 | Tiers 75K, 100K; game day scenario 2; postmortem; backup drill |
| **Tue 16** | `cusdev-synthesis.md`, unit economics with real infra prices | `presentation/dev-info.md` | Freeze features; bug fixes only | `REPORT.md` final + graphs; `finops.md`; `infra-info.md` |
| **Wed 17** | Deck; rehearse 7 min twice | Q&A drill | Q&A drill | Q&A drill; **by 18:00:** gitleaks on full history, every PR linked to a labeled issue, `.txt` with the repo link uploaded to Moodle |

## Added 12.12: contract review + benchmark vs the Әділет bot
The core workflow is now **«Проверить договор»** (PRD v0.4, ADR-0007). New tasks:
| Task | Owner | Evidence |
|---|---|---|
| Run the benchmark protocol in `docs/product/benchmark-vs-adilet.md` (Part A: 20 questions to both systems; Part B: clauses of 2 contracts) and fill the result tables with screenshots | Product + one more teammate | filled tables + screenshots in `docs/product/benchmark/` |
| Ask questions 11a–11d (contracts, Әділет bot) in every remaining interview | everyone | `cusdev-log.md` |
| Collect 3–5 real anonymised contracts (with permission) for the live review eval | Product | `apps/api/evals/contracts/live/` (gitignored if not anonymised) |
| Run `uv run python -m evals.review_run --live` with the Gemini key and put the numbers in the deck | AI & Agents | JSON output committed to `docs/product/benchmark/` |

## Added 13.12: built-in law library
| Task | Owner | Evidence |
|---|---|---|
| Verify the document id of the 2026 Tax Code on the official portal and add it to `CATALOG` in `apps/api/app/services/library.py` (one line + test) | Full-Stack | PR + green CI |
| After the first production sync, record chunk counts per code and sync duration in the deck | Platform | Grafana screenshot / worker log |

## Non-negotiables (each one can zero a section)
- Never commit `.env` or keys. Secrets go only into Lockbox / GitHub environment secrets.
- No direct pushes to `main`; every PR body says `Closes #n`; every commit says `Refs #n`.
- Interviews, users, LOIs and load numbers are **real** and logged with evidence (screenshots,
  anonymized notes, Grafana exports). The automated audit and the individual Q&A check this.
- Commits come from the person who did the work.
