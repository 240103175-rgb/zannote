// #364 on the deployed site: one review screen and one set of counters, checked in a real browser
// against the real model. Throwaway account, deleted at the end; prints statuses and counts only.
// Run: node scripts/ci/prod-review-check.js   (SHOTS=dir for screenshots)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const WEB = process.env.WEB_URL || "https://zannote.kz";
const API = process.env.API_URL || "https://api.zannote.kz";
const SHOTS = process.env.SHOTS || "prod-shots";
const DOCX = path.join(__dirname, "../../apps/web/e2e/fixtures/contract5.docx");
fs.mkdirSync(SHOTS, { recursive: true });
const out = [];
const ok = (name, cond, extra = "") => out.push(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? ` — ${extra}` : ""}`);
const num = async (loc) => Number((await loc.locator("span").first().textContent()).trim());

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ru-RU" });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const failed = [];
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 160)); });
  page.on("response", (r) => { if (r.status() >= 500) failed.push(`${r.status()} ${new URL(r.url()).pathname.replace(/[0-9a-f-]{36}/g, ":id")}`); });
  const email = `smoke-${Date.now()}-r@zannote.kz`;
  const password = `Smoke-${Math.random().toString(36).slice(2)}X9`;
  const rq = page.request;
  const j = async (method, p, data) => {
    const r = await rq.fetch(API + p, { method, data });
    return { s: r.status(), b: r.headers()["content-type"]?.includes("json") ? await r.json() : null };
  };
  try {
    ok("register", (await j("POST", "/v1/auth/register", { email, password, display_name: "CI review" })).s < 300);
    const nb = (await j("POST", "/v1/notebooks", { title: "Проверка студии" })).b.id;
    ok("library Labour Code", (await j("POST", `/v1/notebooks/${nb}/sources/library`, { slug: "labor-code" })).s === 201);
    const up = await rq.post(`${API}/v1/notebooks/${nb}/sources/file`, { multipart: {
      file: { name: "contract.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: fs.readFileSync(DOCX) },
      title: "Трудовой договор № 5 (CI)",
    } });
    const src = (await up.json()).id;
    for (let i = 0; i < 45; i++) {
      const s = (await j("GET", `/v1/notebooks/${nb}/sources`)).b.items.find((x) => x.id === src);
      if (s.status === "ready" || s.status === "failed") break;
      await page.waitForTimeout(2000);
    }

    // 1. start in the notebook tab: the finished review opens the studio by itself
    await page.goto(`${WEB}/app/n/${nb}?tab=review`, { waitUntil: "networkidle" });
    await page.getByTestId("review-source").selectOption({ label: "Трудовой договор № 5 (CI)" });
    await page.getByTestId("review-options").locator("summary").click();
    await page.getByTestId("review-mode").selectOption("quick");
    await page.getByTestId("review-perspective").selectOption("employee");
    const t0 = Date.now();
    await page.getByTestId("review-start").click();
    await page.waitForURL(/\/review\//, { timeout: 240_000 });
    const rid = page.url().split("/review/")[1].split(/[?#]/)[0];
    await page.getByTestId("studio").waitFor();
    ok("finished review opens the studio by itself", (await page.getByTestId("studio").getAttribute("data-status")) === "done",
      `${Math.round((Date.now() - t0) / 1000)} s with the real model`);
    ok("no seasonal decoration in the workspace", (await page.getByTestId("garland").count()) === 0);

    // 2. counters: every tile equals the server's stats
    const st = (await j("GET", `/v1/notebooks/${nb}/reviews/${rid}`)).b.stats;
    out.push(`INFO  stats: clauses=${st.clauses} checked=${st.clauses_checked} conflict=${st.clauses_conflict} missing=${st.missing} findings=${st.findings} issues=${st.issues} critical=${st.critical}`);
    const tiles = { issues: st.issues, critical: st.critical, conflict: st.clauses_conflict, missing: st.missing,
      compliant: st.clauses_compliant, nonorm: st.clauses_not_covered, unchecked: st.clauses_unchecked };
    let same = true;
    for (const [id, n] of Object.entries(tiles)) if ((await num(page.getByTestId(`ov-${id}`))) !== n) same = false;
    ok("overview tiles = server stats", same);
    ok("findings = clauses + missing", st.findings === st.clauses + st.missing, `${st.findings} = ${st.clauses} + ${st.missing}`);
    ok("«decided» line", (await page.getByTestId("studio-decided").textContent()) === `Решено 0 из ${st.issues}`);
    await page.screenshot({ path: `${SHOTS}/studio-overview.png`, animations: "disabled" });

    // 3. the cited provision: whole article, cited paragraph in view, provenance
    await page.getByTestId("studio-item").first().click();
    const cite = page.getByTestId("studio-cite").first();
    if (await cite.count()) {
      const label = (await cite.textContent()).trim();
      await cite.click();
      const law = page.getByTestId("studio-source");
      await law.getByTestId("law-cited").waitFor({ timeout: 20_000 });
      ok("law panel: article + cited paragraph in view", await law.getByTestId("law-cited").isVisible(), label);
      const art = (await law.getByTestId("law-article").locator("p").first().textContent()).trim();
      ok("the cited article matches the citation", label.includes(art.split(" > ").pop().replace(/\.$/, "")), art);
      const prov = await law.getByTestId("law-provenance").textContent();
      ok("provenance: status and dates, import ≠ effective", /Статус акта/.test(prov) && /не даты вступления/.test(prov));
      ok("no invented effective date", /не указана/.test(prov) || /Вступил в силу/.test(prov));
      await law.screenshot({ path: `${SHOTS}/law-panel.png`, animations: "disabled" });
      await law.getByTestId("law-close").click();
    } else {
      out.push("INFO  the first finding has no citation (missing provision); law panel step skipped");
    }

    // 4. a decision moves every counter, survives a reload, and the notebook card agrees
    const btn = page.getByTestId("studio-accept").or(page.getByTestId("studio-defer")).first();
    ok("decision control has a tooltip", !!(await btn.getAttribute("title")));
    await page.getByTestId("studio-inspector").screenshot({ path: `${SHOTS}/decision-controls.png`, animations: "disabled" });
    await btn.click();
    await page.getByTestId("studio-status-line").waitFor();
    const after = (await j("GET", `/v1/notebooks/${nb}/reviews/${rid}`)).b.stats;
    ok("decision saved in the DB", after.issues_decided === 1, `issues_decided=${after.issues_decided}`);
    await page.reload({ waitUntil: "networkidle" });
    ok("counter after reload", (await page.getByTestId("studio-decided").textContent()) === `Решено 1 из ${after.issues}`);
    await page.getByTestId("studio-crumbs").getByRole("link", { name: "Проверка студии" }).click();
    await page.getByTestId("review-card").first().waitFor();
    const line = await page.getByTestId("review-summary").first().textContent();
    ok("notebook card shows the same counters", line.includes(`решено 1 из ${after.issues}`) && line.includes(`замечаний: ${after.issues}`), line);
    ok("no legacy report in the notebook", (await page.getByTestId("finding").count()) === 0);
    await page.screenshot({ path: `${SHOTS}/notebook-review-tab.png`, animations: "disabled" });

    // 5. an existing review opens in the studio from the contracts list
    await page.goto(`${WEB}/app/contracts`, { waitUntil: "networkidle" });
    await page.getByTestId("contract-row").first().getByRole("link").first().click();
    await page.waitForURL(/\/review\//);
    const studio = await page.getByTestId("studio").waitFor({ timeout: 20_000 }).then(() => true, () => false);
    ok("contracts list opens the studio", studio);
  } catch (e) {
    out.push(`ERROR ${String(e.message).split("\n")[0].slice(0, 200)}`);
  } finally {
    const d = await rq.post(`${API}/v1/me/delete`, { data: { confirm_email: email } });
    out.push(`account deleted: HTTP ${d.status()}`);
    out.push(`console errors: ${consoleErrors.length}${consoleErrors.length ? ` — ${[...new Set(consoleErrors)].slice(0, 5).join(" | ")}` : ""}`);
    out.push(`5xx responses: ${failed.length}${failed.length ? ` — ${[...new Set(failed)].join(" | ")}` : ""}`);
    console.log(out.join("\n"));
    await browser.close();
  }
})();
