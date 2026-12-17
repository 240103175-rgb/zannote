// Screenshots of the live Grafana (obs.zannote.kz) for the evidence pack.
// Env: GF_USER, GF_PASS (from the grafana-admin secret, masked in the job log), OUT, TRACE_ID.
// Only dashboards and Explore views are captured; the login form is never captured.
import { chromium } from "playwright";
const base = "https://obs.zannote.kz";
const { GF_USER, GF_PASS, OUT = "evidence", TRACE_ID = "" } = process.env;
const auth = "Basic " + Buffer.from(`${GF_USER}:${GF_PASS}`).toString("base64");
const ds = await (await fetch(`${base}/api/datasources`, { headers: { Authorization: auth } })).json();
const uid = (type) => (Array.isArray(ds) ? ds.find((d) => d.type === type)?.uid : undefined);
const explore = (type, expr) =>
  `${base}/explore?schemaVersion=1&orgId=1&panes=` +
  encodeURIComponent(JSON.stringify({ a: { datasource: uid(type), queries: [{ refId: "A", datasource: { type, uid: uid(type) }, ...expr }], range: { from: "now-30m", to: "now" } } }));
const shots = [
  ["01-red-prod", `${base}/d/zannote-red?orgId=1&var-namespace=zannote-prod&from=now-3h&to=now&kiosk`],
  ["02-use-prod", `${base}/d/zannote-use?orgId=1&var-namespace=zannote-prod&from=now-3h&to=now&kiosk`],
  ["03-k8s-pods-prod", `${base}/d/85a562078cdf77779eaa1add43ccad1e/kubernetes-compute-resources-namespace-pods?orgId=1&var-namespace=zannote-prod&from=now-3h&to=now&kiosk`],
  ["04-tempo-trace", explore("tempo", { queryType: "traceql", query: TRACE_ID })],
  ["05-loki-trace-logs", explore("loki", { expr: `{namespace="zannote-prod"} |= "${TRACE_ID}"` })],
  ["06-red-dev", `${base}/d/zannote-red?orgId=1&var-namespace=zannote-dev&from=now-3h&to=now&kiosk`],
];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, extraHTTPHeaders: { Authorization: auth } });
const page = await ctx.newPage();
for (const [name, url] of shots) {
  try {
    await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(6000);
    await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
    console.log("shot", name);
  } catch (e) {
    console.log("shot failed", name, String(e).slice(0, 160));
  }
}
console.log("datasources:", Array.isArray(ds) ? ds.map((d) => d.type).join(",") : "unreadable");
await browser.close();
