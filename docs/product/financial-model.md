# Financial model — 1K / 10K / 100K users

**Measured inputs:**
- infra run-rate ≈ 200 000 ₸/month (`docs/infra/finops/billing-2026-12-13_17.md`);
- LLM ≈ $0.00196 per question (`unit-economics.md`, list prices × measured tokens);
- prices Pro 3 990 ₸ and Team 14 990 ₸ (`apps/web/src/lib/plans.ts`).

**Everything else is a labelled assumption:**

| Assumption | Value | Why |
|---|---|---|
| Free → paid conversion | 3 % | Common freemium range; **0 measured** (0 paid users) |
| Paid mix | 80 % Pro / 20 % Team → ARPPU 6 190 ₸ | No data |
| Payment fee | 5 % of revenue | Polar fee not verified for KZT |
| Questions per user per month | 30, at ≈ 1 ₸ each (FX 520 ₸/$) | No usage data yet |
| Infra at 10K / 100K users | 2.5× / 10× today's run-rate (500 000 / 2 000 000 ₸) | **Not measured.** The 5K load tier already showed p95 7.5 s on one node, so scaling is needed |

| Users / month | Paid | Revenue | Payment fees | LLM | Infra | Gross margin |
|---|---|---|---|---|---|---|
| 1 000 | 30 | 185 700 ₸ | 9 285 | 30 600 | 200 000 (measured run-rate) | **−29 %** (loss 54 185 ₸) |
| 10 000 | 300 | 1 857 000 ₸ | 92 850 | 306 000 | 500 000 (assumed) | **52 %** |
| 100 000 | 3 000 | 18 570 000 ₸ | 928 500 | 3 060 000 | 2 000 000 (assumed) | **68 %** |

**Break-even** at today's infra: each user contributes 0.03 × 6 190 × 0.95 − 30.6 ≈ 146 ₸/month, so **≈ 1 370 users (≈ 41 paid)** cover 200 000 ₸.

**Cost per contract analysis** ≈ 3 Gemini requests ≈ 3 ₸ (estimate from 32 contracts ≈ 99 requests).

**CAC** is not measurable: there has been no paid acquisition.

**None of these revenues or margins is achieved.** Actual revenue is 0 ₸, and actual infrastructure spend was covered by a grant.

## Cost optimization (from the actual breakdown)
1. **Compute (31 %).** Preemptible nodes for DEV and the workers; scale DEV to zero outside work hours.
2. **Valkey (19 %).** For DEV and low load, Redis inside the cluster instead of a managed host.
3. **PostgreSQL (21 %).** Right-size the host class to the measured connections.
4. **Kubernetes master (21 %).** A fixed cost; keep one shared cluster for DEV and prod, as today.
5. **Logging (2.4 %).** Shorter retention; send app logs to Loki only.
