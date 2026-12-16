// Turns interaction-audit.mjs output into docs/qa/INTERACTION_AUDIT.md tables (#269).
// Usage (from apps/web): node scripts/audit-report.mjs audit.json > ../../docs/qa/INTERACTION_AUDIT.generated.md
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const data = JSON.parse(readFileSync(process.argv[2], "utf8"));
const e2eDir = new URL("../e2e/", import.meta.url).pathname;
const e2e = readdirSync(e2eDir).filter((f) => f.endsWith(".ts")).map((f) => [f, readFileSync(join(e2eDir, f), "utf8")]);

// ids and one-time tokens of the throwaway audit data are not worth committing
const redact = (s) => s.replace(/[0-9a-f-]{36}/g, ":id").replace(/\/join\/(?!unknown-token)[\w-]{20,}/g, "/join/:token")
  .replace(/%2Fjoin%2F[\w-]{20,}/g, "%2Fjoin%2F:token").replace(/\/a\/[\w-]{8,}/g, "/a/:slug").replace(/_rsc=\w+/g, "_rsc=…");
const cell = (s) => redact(String(s ?? "")).replace(/\|/g, "\\|").replace(/\n/g, " ");
function coverage(el) {
  if (!el.testid) return "";
  const hits = e2e.filter(([, src]) => src.includes(`"${el.testid}"`)).map(([f]) => f.replace(".spec.ts", ""));
  return hits.join(", ");
}
/** The API endpoints a click called, ids replaced, page reloads (GET /v1/me …) left out. */
function backend(effect) {
  const m = effect.match(/requests: (.*)$/);
  if (!m) return "";
  const calls = m[1].split(", ").filter((c) => !/^GET \/v1\/(me|billing\/plans|site\/content)$/.test(c));
  return [...new Set(calls.map((c) => c.replace(/[0-9a-f-]{36}/g, ":id").replace(/\?.*$/, "")))].join(", ");
}

function status(el) {
  const e = el.effect ?? "";
  if (e === "NONE" || e.startsWith("BROKEN") || e.startsWith("error")) return "❌ check";
  if ((el.linkStatus ?? 200) >= 400) return `❌ link ${el.linkStatus}`;
  if (e === "not-found") return "⚠ not re-found";
  if (e.startsWith("skipped")) return "↷ e2e";
  if (e.startsWith("input") || e === "disabled") return "—";
  if (e.startsWith("external") || e.startsWith("opens the mail app")) return "↗ external";
  if (e.startsWith("expected")) return "✅ no-op by design";
  return "✅";
}

const out = [];
let total = 0, ok = 0, bad = 0;
for (const r of data.results) for (const el of r.elements) { total++; const s = status(el); if (s.startsWith("✅")) ok++; if (s.startsWith("❌")) bad++; }
out.push(`Run: ${data.at} against ${data.web}. Elements: ${total}, verified effect: ${ok}, needing a look: ${bad}.`, "");
out.push("### Routes", "", "| Route | Page | Lands on | Elements | 1280 overflow | 768 overflow | 390 overflow | Console errors | Failed requests |", "|---|---|---|---|---|---|---|---|---|");
for (const r of data.results) {
  const v = Object.fromEntries(r.views.map((x) => [x.viewport, x]));
  const errs = [...new Set(r.views.flatMap((x) => x.consoleErrors))];
  const failed = [...new Set(r.views.flatMap((x) => x.failed))];
  out.push(`| \`${cell(r.path.replace(/[0-9a-f-]{36}/g, ":id").replace(/\/a\/[\w-]+/, "/a/:slug"))}\` | ${cell(r.name)} | \`${cell((r.landed ?? "").replace(/[0-9a-f-]{36}/g, ":id"))}\` | ${r.elements.length} | ${v[1280]?.overflow ?? "?"} | ${v[768]?.overflow ?? "?"} | ${v[390]?.overflow ?? "?"} | ${cell(errs.join("; ").slice(0, 160)) || "0"} | ${cell(failed.join("; ").slice(0, 160)) || "0"} |`);
}
for (const r of data.results) {
  out.push("", `### \`${cell(r.path.replace(/[0-9a-f-]{36}/g, ":id").replace(/\/a\/[\w-]+/, "/a/:slug"))}\` — ${cell(r.name)}`, "");
  out.push("| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |", "|---|---|---|---|---|---|");
  for (const el of r.elements) {
    const label = el.text || el.testid || el.selector.split(" > ").slice(-2).join(" > ");
    const effect = (el.effect ?? "").replace(/[0-9a-f-]{36}/g, ":id");
    out.push(`| ${cell(label)}${el.testid ? ` \`${el.testid}\`` : ""} | ${el.kind} | ${cell(effect.replace(/; ?requests: .*/, "").replace(/^requests: .*/, "API call").slice(0, 120))}${el.linkStatus ? ` (link ${el.linkStatus})` : ""} | ${cell(backend(effect))} | ${cell(coverage(el))} | ${status(el)} |`);
  }
  const small = r.views.find((x) => x.viewport === 390)?.smallTargets ?? [];
  if (small.length) out.push("", `Tap targets under 24 px at 390 px: ${cell(small.join(", "))}`);
}
process.stdout.write(out.join("\n") + "\n");
