# Product validation — status board

Rule from the brief: no application code ships before there is documented evidence of demand.
This board is the single place that shows what is **proven**, what is **in progress**, and
what is **still a hypothesis**. Update it every day until the defense.

| Requirement | Artifact | Owner | Status |
|---|---|---|---|
| gstack `/office-hours`, `/plan-ceo-review`, `/plan-design-review`, `/plan-eng-review` | `office-hours.md`, `ceo-review.md`, `design-review.md`, `eng-review.md` (raw output + "what we cut/changed") | Product | ☑ run 13.12 by Claude Code (agent) after V1, see timing note in each file; ☐ re-run `/office-hours` live with the Product lead |
| Competitive teardown + kill criteria | `competitive-teardown.md` | Product | ☑ drafted from public sources, ☐ add pricing from calls |
| ≥ 15 Mom Test interviews | `cusdev-script.md`, `cusdev-log.md`, `cusdev-synthesis.md` | Product (+ everyone does ≥ 3) | ☐ 0 / 15 |
| AI-era proof 1: anti-wrapper | `anti-wrapper.md` | Product + AI | ☑ argued; ☐ add a recorded side-by-side vs ChatGPT on 10 questions |
| AI-era proof 2: fake door with real friction | landing pricing → checkout intent (`/v1/billing/checkout`, Polar) | Full-stack | ☑ built; ☐ live on zannote.kz with UTM traffic |
| AI-era proof 3: cold outreach (100 DMs/emails) | `outreach.md` + tracker | Product | ☐ 0 / 100 |
| AI-era proof 4 (bonus): pain mining 100+ complaints | `pain-mining/` | Product + AI | ☐ run the scraper, then tag |
| Concierge pilot (5 users) | `concierge-pilot.md` | Product | ☐ |
| ≥ 20 real external users + funnel | Grafana funnel + `traction.md` | Product | ☐ |
| Unit economics at 1K / 10K / 100K | `unit-economics.md` (`unit_economics.py`) | Product + SRE | ☑ LLM side from published prices; ☐ fill in infra prices |
| 3 iteration cycles < 24 h | `/CHANGELOG.md` + `iteration` issues | All | ☐ 0 / 3 |
