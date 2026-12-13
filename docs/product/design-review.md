# gstack `/plan-design-review` — ZanNote workspace and contract review

| | |
|---|---|
| Skill | `garrytan/gstack` `plan-design-review` @ `87de8cc`: 7 passes (information architecture, interaction states, journey, AI-slop risk, design system, responsive & accessibility, unresolved decisions) |
| Run | 13.12.2026, Claude Code (agent session) on the running app (desktop 1366×850 and Pixel 7), Playwright screenshots |
| Target | `/app/n/<id>` → «Проверка договора» → report → citation viewer |

## Pass results
| Pass | Rating | Notes |
|---|---|---|
| 1. Information architecture | 8/10 | Three panes (sources · work · source) map to the mental model "law + contract → findings → proof". Tabs «Вопросы по закону / Проверка договора» make the second job discoverable. |
| 2. Interaction states | 7/10 → 9/10 | Empty, queued (progress), done, failed states exist. Failed review said "внутренняя ошибка" with no word about the lost quota; stuck reviews spun forever (eng E2). Fixed: failure messages say the review was not charged; stuck reviews end with "не завершилась вовремя". |
| 3. Journey & emotional arc | 8/10 | Headline answers the user's real question first («2 пункта противоречат закону»), then evidence. Disclaimer at the end, not as a wall before the result. |
| 4. AI-slop risk | 9/10 | No generic gradient/hero clichés; the "lawyer's desk" metaphor is specific to the domain; verdicts quote the clause instead of paraphrasing (paraphrased quotes are dropped server-side). |
| 5. Design system | 8/10 | One palette and type scale across landing, app and report; verdict colours are consistent (red / green / dashed grey). |
| **6. Responsive & accessibility** | **4/10 → 8/10** | **D1 (blocker):** below 1080 px the panes stack and the source viewer sits under the whole report. Tapping «ТК РК, Глава 4, Статья 36» on a phone changed nothing visible — the article opened ~2 screens below. The product's core proof moment was broken on mobile, where most HR/accountants first open a link from Telegram. `prefers-reduced-motion` is respected by snow and garland; `aria-live` on the report. |
| 7. Unresolved decisions | — | D2: should the mobile viewer be a bottom sheet instead of scroll-to? Deferred: scroll-to + return is enough to validate; revisit if interviews show heavy mobile use. |

## Findings and actions
| ID | Finding | Evidence | Action |
|---|---|---|---|
| **D1** | Citation tap on phones opens the article off-screen | Pixel 7 screenshot after tap: viewport unchanged; new E2E `e2e/mobile-review.spec.ts` was **red** (`toBeInViewport` failed) | **Fixed:** in the stacked layout the viewer scrolls into view on open and «Закрыть» returns to the clause; mobile Playwright project now runs this test |
| D2 | Bottom-sheet viewer on mobile | design option | Deferred (see pass 7) |
| D3 | Failure copy didn't mention quota | `ReviewPanel.failReason` | Fixed together with eng E1/E2 |

## What we cut or changed
- D1 shipped (branch `fix/mobile-citation-viewer`), with a failing-first mobile E2E.
- D3 shipped with the review-quota fix.
- No new visual features: per `ceo-review.md` the UI is frozen apart from fixes.
