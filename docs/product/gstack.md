# Running the gstack validation skills (before code; commit the raw outputs)

```bash
./scripts/install-skills.sh            # pins garrytan/gstack and installs it for this repo
cd .claude/skills/vendor/gstack && ./setup && cd -
claude                                 # in the repo root, then run in order:
/office-hours        # paste: docs/specs/PRD.md §1–3 + docs/product/competitive-teardown.md
/plan-ceo-review     # → save as docs/product/ceo-review.md
/plan-design-review  # → docs/product/design-review.md
/plan-eng-review     # → docs/product/eng-review.md (attach docs/specs/ARCHITECTURE.md)
```
Rules: save each output **verbatim** (raw), then add a `## What we cut or changed` section
that links to the PRD diff/commit and the issue it produced. The PRD's "Proposed cuts" section
(§4) is the input to `/plan-ceo-review`; update it with the result.
