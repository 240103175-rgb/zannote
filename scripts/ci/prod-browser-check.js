// Browser check of the deployed site (#356 §8). Throwaway account, deleted at the end.
// Prints counts and statuses only. One quick review (a few Gemini calls).
const { chromium } = require("playwright");
const fs = require("fs");
const WEB = "https://zannote.kz", API = "https://api.zannote.kz";
const SHOTS = process.env.SHOTS || "prod-shots";
const DOCX = require("path").join(__dirname, "../../apps/web/e2e/fixtures/contract5.docx");
fs.mkdirSync(SHOTS, { recursive: true });
const res = [];
const ok = (name, cond, extra = "") => { res.push(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true, locale: "ru-RU" });
  const page = await ctx.newPage();
  const consoleErrors = [], failed = [];
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 160)); });
  page.on("response", (r) => { if (r.status() >= 500) failed.push(`${r.status()} ${new URL(r.url()).pathname.replace(/[0-9a-f-]{36}/g, ":id")}`); });
  page.on("requestfailed", (r) => { const u = new URL(r.url()); if (!u.pathname.startsWith("/_next/static")) failed.push(`failed ${u.host}${u.pathname.replace(/[0-9a-f-]{36}/g, ":id")} ${r.failure()?.errorText}`); });
  const email = `smoke-${Date.now()}-b@zannote.kz`, password = "Smoke-" + Math.random().toString(36).slice(2) + "X9";
  const rq = page.request;
  const j = async (method, path, data) => { const r = await rq.fetch(API + path, { method, data }); return { s: r.status(), b: r.headers()["content-type"]?.includes("json") ? await r.json() : null }; };
  try {
    let r = await j("POST", "/v1/auth/register", { email, password, display_name: "CI browser" });
    ok("register (cookie)", r.s === 201 || r.s === 200, `HTTP ${r.s}`);
    const nb = (await j("POST", "/v1/notebooks", { title: "Проверка браузера" })).b.id;
    r = await j("POST", `/v1/notebooks/${nb}/sources/library`, { slug: "labor-code" });
    ok("library law added", r.s === 201, `HTTP ${r.s}`);
    const up = await rq.post(`${API}/v1/notebooks/${nb}/sources/file`, { multipart: { file: { name: "contract.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: fs.readFileSync(DOCX) }, title: "Трудовой договор № 5 (CI)" } });
    const src = (await up.json()).id;
    for (let i = 0; i < 45; i++) { const s = (await j("GET", `/v1/notebooks/${nb}/sources`)).b.items.find((x) => x.id === src); if (s.status === "ready" || s.status === "failed") break; await page.waitForTimeout(2000); }
    const t0 = Date.now();
    r = await j("POST", `/v1/notebooks/${nb}/reviews`, { source_id: src, mode: "quick", perspective: "employee" });
    const rid = r.b.id; let rv;
    for (let i = 0; i < 90; i++) { rv = (await j("GET", `/v1/notebooks/${nb}/reviews/${rid}`)).b; if (rv.status === "done" || rv.status === "failed") break; await page.waitForTimeout(4000); }
    ok("quick review with real model", rv.status === "done", `status=${rv.status} ${Math.round((Date.now() - t0) / 1000)} s, findings=${rv.findings.length}`);

    // studio
    await page.goto(`${WEB}/app/n/${nb}/review/${rid}`, { waitUntil: "networkidle" });
    await page.getByTestId("studio").waitFor();
    ok("studio opens", (await page.getByTestId("studio").getAttribute("data-status")) === "done");
    ok("breadcrumbs visible", await page.getByTestId("studio-crumbs").isVisible());
    await page.screenshot({ path: `${SHOTS}/studio.png`, animations: "disabled" });
    await page.getByTestId("studio-export").click();
    await page.screenshot({ path: `${SHOTS}/export-menu.png`, animations: "disabled" });
    for (const id of ["export-pdf-draft", "export-pdf-report", "export-pdf-risk", "export-original-pdf"]) {
      if (!(await page.getByTestId(id).isVisible())) await page.getByTestId("studio-export").click();
      const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.getByTestId(id).click()]);
      const p = await dl.path(); const head = fs.readFileSync(p).subarray(0, 4).toString();
      ok(`download ${id}`, head === "%PDF", `${dl.suggestedFilename().endsWith(".pdf") ? ".pdf" : dl.suggestedFilename()} ${fs.statSync(p).size} bytes`);
      fs.copyFileSync(p, `${SHOTS}/${id}.pdf`);
    }
    await page.keyboard.press("Escape");
    await page.getByTestId("studio-view-original").click();
    await page.getByTestId("docx-preview").waitFor({ timeout: 20_000 });
    ok("DOCX preview + limits note", await page.getByTestId("docx-limits").isVisible());
    await page.screenshot({ path: `${SHOTS}/docx-preview.png`, animations: "disabled" });

    // contracts: filter kept after going into the studio and back
    await page.goto(`${WEB}/app/contracts`, { waitUntil: "networkidle" });
    await page.getByTestId("contracts-search").fill("Трудовой");
    await page.waitForTimeout(800);
    await page.getByTestId("contract-row").first().getByRole("link").first().click();
    await page.getByTestId("studio").waitFor();
    await page.getByTestId("studio-crumbs-back").click();
    await page.waitForURL(/\/app\/contracts/);
    ok("back keeps the contracts search", (await page.getByTestId("contracts-search").inputValue()) === "Трудовой", page.url().replace(WEB, ""));
    await page.screenshot({ path: `${SHOTS}/contracts.png`, animations: "disabled" });

    // library law page: legal status block
    await page.goto(`${WEB}/library/labor-code`, { waitUntil: "networkidle" });
    ok("law page shows legal status block", await page.getByTestId("law-status").isVisible());
    await page.screenshot({ path: `${SHOTS}/law-status.png`, animations: "disabled" });
    const meta = (await j("GET", "/v1/library/labor-code/text")).b?.meta;
    res.push(`INFO  law meta on prod: ${JSON.stringify(meta && { legal_status: meta.legal_status, effective_on: meta.effective_on, synced: !!meta.synced_at, repealed_articles: meta.repealed_articles, amended_in_text_on: meta.amended_in_text_on })}`);

    // kk / en localisation of the studio
    for (const lang of ["kk", "en"]) {
      await ctx.addCookies([{ name: "zn_lang", value: lang, domain: "zannote.kz", path: "/" }]);
      await page.goto(`${WEB}/app/n/${nb}/review/${rid}`, { waitUntil: "networkidle" });
      await page.getByTestId("studio").waitFor();
      await page.screenshot({ path: `${SHOTS}/studio-${lang}.png`, animations: "disabled" });
      ok(`studio renders in ${lang}`, (await page.locator("html").getAttribute("lang")) === lang);
    }
  } catch (e) {
    res.push("ERROR " + String(e.message).split("\n")[0].slice(0, 200));
  } finally {
    const d = await rq.post(`${API}/v1/me/delete`, { data: { confirm_email: email } });
    res.push(`account deleted: HTTP ${d.status()}`);
    res.push(`console errors: ${consoleErrors.length}${consoleErrors.length ? " — " + [...new Set(consoleErrors)].slice(0, 5).join(" | ") : ""}`);
    res.push(`failed requests (5xx / network): ${failed.length}${failed.length ? " — " + [...new Set(failed)].slice(0, 8).join(" | ") : ""}`);
    console.log(res.join("\n"));
    await browser.close();
  }
})();
