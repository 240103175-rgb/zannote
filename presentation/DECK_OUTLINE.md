# Defense deck (7 min, 12 slides) → `final_presentation.pdf`

Source: `presentation/deck/deck.html`. Rebuild:
```bash
cd apps/web && node ../../presentation/deck/build.mjs
```

| # | Slide | Time | Speaker |
|---|---|---|---|
| 0 | Title: Contract Intelligence Workspace | 10 s | Product |
| 1 | Pivot: NotebookLM-style notebook → contract review; why it is more than a prompt | 40 s | Product |
| 2 | Demo: Contract Intelligence Studio (live, ≈ 90 s) | 90 s | Full-stack |
| 3 | Legal benchmark on prod (technical validation, AI-made labels) | 35 s | AI |
| 4 | Business model: tiers, Polar sandbox, cost (estimate vs measured), 3 owner-feedback cycles | 40 s | Product |
| 5 | Application architecture | 30 s | Full-stack |
| 6 | AI-native pipeline: skills 16/19, orchestrator budgets, tests | 35 s | AI |
| 7 | Infrastructure, security, CI/CD | 30 s | Platform |
| 8 | OpenTelemetry: live trace, latency, log↔trace, DEV drills | 35 s | Platform |
| 9 | Load: measured 1K and 5K, bottleneck | 30 s | Platform |
| 10 | Limitations (market validation, phone runs, restore, 10K+) | 20 s | Product |
| 11 | Close | 10 s | all |

**Rules:**
- Every number has its source in the slide footer.
- Owner feedback is never presented as customer feedback.
- Estimates are tagged «оценка».
- Unexecuted items appear only on the limitations slide.

Detailed compliance tables stay in `product-info.md`, `dev-info.md`, `infra-info.md`.
