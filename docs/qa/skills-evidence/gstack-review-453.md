# gstack `review`: pre-landing review of PR #453 (17 Dec 2026)

| | |
|---|---|
| Skill | `review`, garrytan/gstack @87de8cc (`.claude/skills/vendor/gstack/review/`) |
| Mode | **Inline, by hand.** The skill's helper binaries (`gstack-review-log`, `gstack-review-precision`, `gstack-gate-diff`) are not installed in this environment (`~/.claude/skills/gstack/bin` is missing). So the log, gate and precision steps were **not** run. Applied: Step 0–1 (base `main`, diff from the merge base), Step 2 checklist (`checklist.md`, both passes), Step 4 critical pass with confidence calibration, Step 5 fix-first. |
| Diff | 3 files, +70 / −4: `agents/oncall/responder.py`, `agents/tests/test_oncall.py`, `scripts/ci/evidence/collect.py` |

`PR type: mixed` (application + scripts/tooling)

## Pass 1: critical
| Category | Result |
|---|---|
| SQL & data safety | n/a: no SQL |
| Race conditions | none. The port-forward is per-call and terminated in `finally`. |
| **LLM output trust boundary** | **Finding, see below** |
| Shell injection | none. `subprocess.Popen` gets a list with fixed arguments, no shell. |
| Enum completeness | n/a |
| Gate integrity | Inventory: 1 test file, only additions. No relaxed gate. |

## Pass 2: informational
- **Async/sync mixing:** `alertmanager()` is `async def` but calls sync `httpx` (`gather`, `send_telegram`). This predates the diff and is not changed by it. Pages are rare, so it is not fixed here.
- **Timing-dependent behaviour:** `inject()` retries for up to 20 s while the port-forward starts. A failure is recorded as `HTTP 0`, not hidden.

## Findings
`Pre-Landing Review: 1 issue (0 critical, 1 informational)`

- `[INFORMATIONAL] (7/10) agents/oncall/responder.py` (`page handled` log line).
  - **Problem:** `confidence` is logged as-is. In `diagnose()` it comes from Gemini's JSON (`json.loads(...["text"])`), so a model answer with a newline could forge a second log line in Loki.
  - **Fix-first:** auto-fixed. The value is collapsed to one line and capped at 40 chars.
  - **Test:** `test_llm_confidence_cannot_forge_log_lines`.

`Gate edits: none`. `agents` checks after the fix: ruff, mypy and 32 tests pass.
