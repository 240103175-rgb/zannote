// Hybrid real-user simulation: protocol VUs (backend/DB saturation) + real headless Chromium VUs
// (frontend degradation: LCP/FCP/INP, JS errors) in ONE test, parameterized by tier.
//   k6 run -e TIER=10k -e BASE_URL=https://dev.zannote.kz hybrid.js
// Never targets GET /health: every request is part of a user journey.
import { browser } from "k6/browser";
import { check } from "k6";
import { Counter } from "k6/metrics";
import http from "k6/http";
import { TIER, BASE, LAW, QUESTIONS, login } from "./lib/common.js";
import { reader, creator, power, asyncHeavy } from "./lib/personas.js";

const cfg = JSON.parse(open("./config/tiers.json"));
const W = cfg.personas;
const uiErrors = new Counter("ui_errors");
const secs = (d) => parseInt(d) * (d.endsWith("m") ? 60 : 1);
const vus = (w) => Math.max(1, Math.round(TIER.protocol_vus * w));

function protocolScenario(exec, weight) {
  return {
    executor: "ramping-vus", exec, startVUs: 0, gracefulRampDown: "30s",
    stages: [{ duration: TIER.ramp, target: vus(weight) }, { duration: TIER.hold, target: vus(weight) },
             { duration: "1m", target: 0 }],
  };
}

export const options = {
  scenarios: {
    readers: protocolScenario("readerFlow", W.reader.weight),
    creators: protocolScenario("creatorFlow", W.creator.weight),
    power_users: protocolScenario("powerFlow", W.power.weight),
    async_heavy: protocolScenario("asyncFlow", W.async.weight),
    browsers: {
      executor: "constant-vus", exec: "browserFlow", vus: TIER.browser_vus,
      duration: `${secs(TIER.ramp) + secs(TIER.hold)}s`, startTime: "30s",
      options: { browser: { type: "chromium" } },
    },
  },
  thresholds: {
    // pass/fail gate, plus a stop condition: above 5 % failed requests (after 1 min of data)
    // the run aborts instead of hammering a saturated environment (cost and shared-node safety)
    http_req_failed: ["rate<0.01", { threshold: "rate<0.05", abortOnFail: true, delayAbortEval: "1m" }],
    "http_req_duration{name:get_notebook}": ["p(95)<300"],
    "http_req_duration{name:get_chunk}": ["p(95)<300"],
    "http_req_duration{name:ask_question}": ["p(95)<8000"],
    browser_web_vital_lcp: ["p(75)<2500"],
    // INP is recorded but not gated: k6/browser's CDP key dispatch inflates keyboard event
    // timings (same journey in Playwright on the same Chrome: 0 interactions > 100 ms).
    browser_web_vital_fcp: ["p(75)<1800"],
    ui_errors: ["count<10"],
    // second stop condition: reads slower than 10 s at p95 means the tier is past saturation
    "http_req_duration{name:list_notebooks}": ["p(95)<300", { threshold: "p(95)<10000", abortOnFail: true, delayAbortEval: "2m" }],
  },
  summaryTrendStats: ["avg", "p(50)", "p(95)", "p(99)", "max"],
  // Before DNS/TLS are live: RESOLVE_IP pins the target host to the ingress IP (protocol VUs);
  // browsers get the same mapping through K6_BROWSER_ARGS=host-resolver-rules=... in the workflow.
  ...(__ENV.RESOLVE_IP ? { hosts: { [BASE.replace(/^https?:\/\//, "").split("/")[0]]: __ENV.RESOLVE_IP } } : {}),
  insecureSkipTLSVerify: __ENV.INSECURE_TLS === "1",
};

// Free-plan quota (402), duplicate source (409) and rate limiting (429) are correct product
// behaviour under load, not failures; everything else >= 400 counts toward http_req_failed.
http.setResponseCallback(http.expectedStatuses({ min: 200, max: 399 }, 402, 409, 429));

// Each VU keeps its own auth + notebook across iterations (realistic session state).
const sessions = {};
function session() {
  if (!sessions[__VU]) sessions[__VU] = { h: login(), state: {} };
  return sessions[__VU];
}
export function readerFlow() { const s = session(); if (!s.state.notebook) creator(s.h, s.state); reader(s.h, s.state); }
export function creatorFlow() { const s = session(); creator(s.h, s.state); }
export function powerFlow() { const s = session(); power(s.h, s.state); }
export function asyncFlow() { const s = session(); asyncHeavy(s.h, s.state); }

// A real user cannot type into a form before React hydrates it; wait for the fiber to attach.
async function hydrated(page, selector) {
  await page.waitForFunction(
    (sel) => { const el = document.querySelector(sel); return !!el && Object.keys(el).some((k) => k.startsWith("__react")); },
    { timeout: 15000 }, selector);
}

// Real browser journey = the demo workflow: login -> notebook -> paste law -> ask -> open citation.
export async function browserFlow() {
  const page = await browser.newPage();
  page.on("console", (msg) => { if (msg.type() === "error") uiErrors.add(1); });
  try {
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
    await hydrated(page, "#email");
    await page.locator("#email").type(`br-${__VU}-${Date.now()}@load.zannote.kz`, { delay: 15 });
    await Promise.all([page.waitForNavigation(), page.locator('[data-testid="dev-login"]').click()]);
    await hydrated(page, '[data-testid="nb-title"]');
    await page.locator('[data-testid="nb-title"]').type("Нагрузка UI", { delay: 30 });
    await Promise.all([page.waitForNavigation(), page.locator('[data-testid="nb-create"]').click()]);
    await hydrated(page, '[data-testid="question"]');
    await page.locator('[data-testid="tab-text"]').click();
    // keystrokes at a human pace (k6 `fill` does not update React-controlled inputs; burst-typing
    // with no delay queues hundreds of input events and inflates INP — a harness artifact)
    await page.locator('[data-testid="src-title"]').type("ТК РК", { delay: 15 });
    await page.locator('[data-testid="src-text"]').type(`${LAW}\n${Date.now()}`, { delay: 5 });
    await page.locator('[data-testid="src-add"]').click();
    await page.locator('[data-testid="source"][data-status="ready"]').waitFor({ timeout: 30000 });
    await page.locator('[data-testid="question"]').type(QUESTIONS[0], { delay: 20 });
    await page.locator('[data-testid="ask"]').click();
    const answer = page.locator('[data-testid="answer"]'); // fresh notebook: exactly one answer
    await answer.waitFor({ timeout: 20000 });
    const ok = (await answer.getAttribute("data-status")) === "ok";
    check(ok, { "ui: cited answer rendered": (v) => v });
    if (ok) {
      await page.locator('[data-testid="cite"] >> nth=0').click();
      await page.locator('[data-testid="viewer"] mark.cited').waitFor({ timeout: 5000 });
    }
  } catch (e) {
    uiErrors.add(1);
    console.error(`ui journey failed: ${e}`);
  } finally {
    await page.close();
  }
}

export function handleSummary(data) {
  // RESULT_PREFIX=local- keeps laptop/CI baselines out of the cluster tier table (report.py globs <tier>-*).
  const out = `results/${__ENV.RESULT_PREFIX || ""}${__ENV.TIER || "1k"}-${new Date().toISOString().slice(0, 16).replace(":", "")}.json`;
  const json = JSON.stringify(data);
  // CI_SUMMARY=1 also prints the summary between markers, so it can be read back from the job log.
  const ci = __ENV.CI_SUMMARY === "1" ? `\n===K6_SUMMARY_BEGIN===\n${json}\n===K6_SUMMARY_END===\n` : "";
  return { [out]: json, stdout: `\nSaved ${out}\n${ci}` };
}
