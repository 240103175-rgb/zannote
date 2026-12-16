// Interaction audit (#269): visit every route, list every visible interactive element, click each
// one on a fresh page and record what actually happened (navigation, DOM change, API request,
// popup, download, clipboard). Also: console errors, failed requests, horizontal overflow at
// 1280/768/390 px, and the status of every internal link.
//
// Runs against a local or test stack with a throwaway account it creates itself; never against
// production data. Usage (from apps/web):
//   WEB_URL=http://localhost:3000 API_URL=http://localhost:8000 node scripts/interaction-audit.mjs out.json
import { chromium, request } from "playwright";
import { writeFileSync } from "node:fs";

const WEB = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8000";
const OUT = process.argv[2] ?? "interaction-audit.json";
const ADMIN = process.env.AUDIT_ADMIN_EMAIL ?? "audit-admin@zannote.kz";
const PASSWORD = "Audit-password-1";
// never clicked: they end the session the audit runs in, or delete data (e2e covers them)
const DESTRUCTIVE = /^(выйти|выйти со всех устройств|выйти на всех других устройствах|удалить аккаунт навсегда|удалить навсегда)$/i;
const CONTRACT = `ТРУДОВОЙ ДОГОВОР № 17
1. Испытательный срок
1.1. Работнику устанавливается испытательный срок продолжительностью 6 месяцев.
2. Рабочее время
2.1. Продолжительность рабочего времени работника составляет 48 часов в неделю.`;

async function account(email) {
  const api = await request.newContext({ baseURL: API });
  let r = await api.post("/v1/auth/register", { data: { email, password: PASSWORD, display_name: "Аудит" } });
  if (!r.ok()) r = await api.post("/v1/auth/login", { data: { email, password: PASSWORD } });
  if (!r.ok()) throw new Error(`auth ${email}: ${r.status()} ${await r.text()}`);
  return api;
}

/** A notebook with a library law, a contract, a finished review, an answer and an invite link. */
async function seed(api) {
  const nb = await (await api.post("/v1/notebooks", { data: { title: "Аудит: трудовой договор" } })).json();
  await api.post(`/v1/notebooks/${nb.id}/sources/library`, { data: { slug: "labor-code" } });
  const src = await (await api.post(`/v1/notebooks/${nb.id}/sources/text`, {
    data: { title: "Трудовой договор № 17", text: CONTRACT },
  })).json();
  for (let i = 0; i < 30; i++) {
    const s = await (await api.get(`/v1/notebooks/${nb.id}/sources`)).json();
    if (s.items.every((x) => x.status === "ready")) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const rev = await (await api.post(`/v1/notebooks/${nb.id}/reviews`, { data: { source_id: src.id } })).json();
  const ans = await (await api.post(`/v1/notebooks/${nb.id}/questions`, {
    data: { text: "Можно ли уволить работника во время больничного?" },
  })).json();
  let slug = null;
  if (ans.id) {
    const p = await api.post(`/v1/answers/${ans.id}/publish`);
    if (p.ok()) slug = (await p.json()).public_slug;
  }
  const link = await api.post(`/v1/notebooks/${nb.id}/share-links`, { data: { role: "viewer" } });
  const token = link.ok() ? (await link.json()).token : null;
  return { nb: nb.id, review: rev.id, slug, token };
}

function routes(s) {
  const pub = [
    ["/", "Главная"], ["/pricing", "Тарифы"], ["/privacy", "Конфиденциальность"], ["/terms", "Условия"],
    ["/login", "Вход"], ["/register", "Регистрация"], ["/join/unknown-token", "Неверное приглашение"],
    ["/library", "Библиотека законов"], ["/library?q=%D1%81%D1%82.%2052", "Поиск по библиотеке"], ["/library/labor-code", "Страница закона"],
    ["/this-page-does-not-exist", "404"],
  ];
  if (s.slug) pub.push([`/a/${s.slug}`, "Опубликованный ответ"]);
  const app = [
    ["/app", "Мои блокноты"], [`/app/n/${s.nb}`, "Блокнот: вопросы"],
    [`/app/n/${s.nb}?tab=review&review=${s.review}`, "Блокнот: проверка договора"],
    ["/app/account", "Аккаунт"], ["/app/admin", "Админка (не админ)"],
    ["/billing/checkout?plan=pro", "Оформление Pro"], ["/billing/success", "Оплата прошла"],
  ];
  if (s.token) app.push([`/join/${s.token}`, "Приглашение (уже участник)"]);
  return { pub, app, admin: [["/app/admin", "Админка (админ)"]] };
}

async function context(browser, api, viewport) {
  const ctx = await browser.newContext({ viewport, baseURL: WEB });
  if (api) await ctx.addCookies((await api.storageState()).cookies);
  await ctx.addInitScript(() => {
    localStorage.setItem("zn_prefs", JSON.stringify({ snow: false, garland: false, theme: "light" }));
    window.__copied = 0;
    const orig = navigator.clipboard?.writeText?.bind(navigator.clipboard);
    if (orig) navigator.clipboard.writeText = (t) => { window.__copied++; return orig(t).catch(() => undefined); };
    window.print = () => { window.__printed = (window.__printed ?? 0) + 1; };
  });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: WEB });
  return ctx;
}

async function open(page, path, quick = false) {
  await page.goto(path, { waitUntil: "load" });
  if (quick) {
    // pages that poll never reach network idle: give client data a moment instead
    await page.waitForTimeout(1200);
    return;
  }
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
  await page.waitForTimeout(300);
}

/** Visible interactive elements with a selector that finds the same element after a reload. */
async function inventory(page) {
  return page.evaluate(() => {
    const SEL = "a[href], button, input:not([type=hidden]), select, textarea, [role=tab], [role=menuitem], [role=switch], summary";
    const path = (el) => {
      const parts = [];
      for (let e = el; e && e.nodeType === 1 && e !== document.body; e = e.parentElement) {
        const tag = e.tagName.toLowerCase();
        const same = e.parentElement ? [...e.parentElement.children].filter((c) => c.tagName === e.tagName) : [];
        parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(e) + 1})` : tag);
      }
      return `body > ${parts.join(" > ")}`;
    };
    return [...document.querySelectorAll(SEL)].filter((el) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && !el.closest("[aria-hidden=true]");
    }).map((el) => {
      const attr = (n) => el.getAttribute(n) ?? "";
      const label = [attr("aria-label"), el.innerText, attr("placeholder"), attr("title")].find(Boolean) ?? "";
      const r = el.getBoundingClientRect();
      return {
        selector: path(el),
        tag: el.tagName.toLowerCase(),
        type: attr("type"),
        role: attr("role"),
        text: label.trim().replace(/\s+/g, " ").slice(0, 70),
        href: el.getAttribute("href"),
        testid: attr("data-testid"),
        disabled: el.disabled === true || attr("aria-disabled") === "true",
        inForm: Boolean(el.closest("form")),
        current: ["aria-selected", "aria-pressed", "aria-checked"].some((n) => attr(n) === "true") || el.hasAttribute("aria-current"),
        small: r.width < 24 || r.height < 24,
      };
    });
  });
}

const isExternal = (href) => /^https?:/.test(href ?? "") && !href.startsWith(WEB);
const isSubmit = (el) => el.type === "submit" || (el.tag === "button" && el.inForm && !el.type);

function kind(el) {
  if (["input", "select", "textarea"].includes(el.tag)) return "form-field";
  if (el.tag === "a") return isExternal(el.href) ? "external-link" : "navigation";
  return isSubmit(el) ? "form-submit" : "action";
}

/** Why a click that changed nothing is still correct, or "NONE" when there is no reason. */
async function expectedNoop(page, el, url) {
  const here = new URL(url);
  if (el.href && !el.href.startsWith("#") && new URL(el.href, url).pathname === here.pathname && new URL(el.href, url).search === here.search) return "expected: link to the page already open";
  if (el.current) return "expected: already selected";
  if (el.inForm) {
    const invalid = await page.evaluate(() => document.querySelectorAll("form :invalid").length).catch(() => 0);
    if (invalid) return `expected: browser blocks the empty form (${invalid} required field${invalid > 1 ? "s" : ""})`;
  }
  return "NONE";
}

/** Record what a page does after a click: requests, new tabs, downloads, browser dialogs. */
function watch(page) {
  const seen = { requests: [], popup: false, download: false, dialog: false };
  page.on("request", (r) => {
    if (r.url().startsWith(API) || r.method() !== "GET") seen.requests.push(`${r.method()} ${r.url().replace(API, "").replace(WEB, "")}`);
  });
  page.on("popup", () => { seen.popup = true; });
  page.on("download", () => { seen.download = true; });
  page.on("dialog", (d) => { seen.dialog = true; void d.dismiss(); });
  return seen;
}

async function countMutations(page) {
  await page.evaluate(() => {
    window.__mut = 0;
    new MutationObserver((ms) => { window.__mut += ms.filter((m) => !(m.target instanceof Element && m.target.closest("[aria-hidden=true]"))).length; })
      .observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
}

async function activate(page, loc, el) {
  // a skip link is hidden until it gets keyboard focus: use it the way a keyboard user does
  if (el.href?.startsWith("#")) { await loc.focus(); await page.keyboard.press("Enter"); }
  else await loc.click({ timeout: 3000 });
  await page.waitForTimeout(900);
}

/** The observed effects, most telling first. */
function describe(seen, marks, before, after) {
  const effects = [
    [after !== before, `url → ${after.replace(WEB, "") || "/"}`],
    [seen.popup, "new tab"], [seen.download, "download"], [seen.dialog, "browser dialog"],
    [marks.copied, "copied to clipboard"], [marks.printed, "print dialog"],
    [seen.requests.length, `requests: ${[...new Set(seen.requests)].slice(0, 3).join(", ")}`],
  ].filter(([hit]) => hit).map(([, text]) => text);
  if (!effects.length && marks.mut) effects.push(`UI changed (${marks.mut} DOM mutations)`);
  return effects;
}

/** Click one element on a fresh load of the route and report what changed. */
async function probe(ctx, path, el) {
  const page = await ctx.newPage();
  const seen = watch(page);
  try {
    await open(page, path, true);
    const loc = page.locator(el.selector).first();
    if (!(await loc.isVisible().catch(() => false))) return { effect: "not-found" };
    await countMutations(page);
    const before = page.url();
    seen.requests = [];
    await activate(page, loc, el);
    const marks = await page.evaluate(() => ({ mut: window.__mut ?? 0, copied: window.__copied ?? 0, printed: window.__printed ?? 0 }))
      .catch(() => ({ mut: 0, copied: 0, printed: 0 }));
    const effects = describe(seen, marks, before, page.url());
    if (!effects.length) effects.push(await expectedNoop(page, el, before));
    return { effect: effects.join("; ") };
  } catch (e) {
    return { effect: `error: ${String(e.message ?? e).split("\n")[0].slice(0, 120)}` };
  } finally {
    await page.close();
  }
}

async function scan(ctx, path, viewport) {
  const page = await ctx.newPage();
  const consoleErrors = [], failed = [];
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 200)); });
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message.slice(0, 200)}`));
  page.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.request().method()} ${r.url().replace(API, "api:").replace(WEB, "")}`); });
  page.on("requestfailed", (r) => failed.push(`failed ${r.url().replace(API, "api:").replace(WEB, "")} ${r.failure()?.errorText ?? ""}`));
  await open(page, path);
  // a page may redirect on the client (e.g. to /login): read it once it has settled
  let overflow = 0, title = "", els = [];
  for (let i = 0; i < 3; i++) {
    try {
      overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      title = await page.title();
      els = await inventory(page);
      break;
    } catch {
      await page.waitForLoadState("load").catch(() => undefined);
      await page.waitForTimeout(1000);
    }
  }
  const landed = page.url().replace(WEB, "");
  await page.close();
  return { viewport: viewport.width, title, overflow, consoleErrors, failed, els, landed };
}

async function linkStatus(api, href) {
  const r = await api.get(new URL(href, WEB).toString(), { maxRedirects: 5 }).catch(() => null);
  return r ? r.status() : 0;
}

const isMail = (href) => /^(mailto|tel):/.test(href ?? "");

/** The effect of an element that is not clicked, or null when it has to be clicked. */
function notClicked(el, k) {
  if (el.disabled) return "disabled";
  if (k === "form-field") return "input (filled by form tests)";
  if (k === "external-link") return `external: ${el.href}`;
  if (isMail(el.href)) return `opens the mail app (${el.href.split("?")[0]})`;
  if (DESTRUCTIVE.test(el.text)) return "skipped: destructive (covered by e2e)";
  if (el.href === "#" || el.href === "") return "BROKEN: empty href";
  return null;
}

async function inspect(ctx, api, path, el) {
  const k = kind(el);
  const row = { ...el, kind: k, effect: notClicked(el, k) ?? (await probe(ctx, path, el)).effect };
  if (k === "navigation" && el.href && !el.href.startsWith("#") && !isMail(el.href)) row.linkStatus = await linkStatus(api, el.href);
  return row;
}

function viewSummary(s, vp) {
  const small = vp.width === 390 ? s.els.filter((e) => e.small && e.tag !== "input").map((e) => e.text || e.selector) : [];
  return { viewport: s.viewport, overflow: s.overflow, consoleErrors: s.consoleErrors, failed: s.failed, elements: s.els.length, smallTargets: small };
}

const VIEWPORTS = [{ width: 1280, height: 860 }, { width: 768, height: 1000 }, { width: 390, height: 844 }];

async function auditRoute(browser, api, path, name) {
  const entry = { path, name, views: [], elements: [] };
  for (const vp of VIEWPORTS) {
    const ctx = await context(browser, api, vp);
    const s = await scan(ctx, path, vp);
    entry.views.push(viewSummary(s, vp));
    // elements are clicked once, on the widest layout
    if (vp.width === 1280) {
      Object.assign(entry, { title: s.title, landed: s.landed });
      for (const el of s.els) entry.elements.push(await inspect(ctx, api, path, el));
    }
    await ctx.close();
  }
  return entry;
}

async function auditGroup(browser, api, list, results) {
  for (const [path, name] of list) {
    const entry = await auditRoute(browser, api, path, name);
    results.push(entry);
    console.log(`${path}: ${entry.elements.length} elements, no-effect: ${entry.elements.filter((e) => e.effect === "NONE").length}`);
  }
}

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
const anon = await request.newContext({ baseURL: API });
const owner = await account(`audit-${Date.now()}@zannote.kz`);
const seeded = await seed(owner);
const admin = await account(ADMIN);
const r = routes(seeded);
const results = [];
await auditGroup(browser, anon, r.pub, results);
await auditGroup(browser, owner, r.app, results);
await auditGroup(browser, admin, r.admin, results);
await browser.close();
writeFileSync(OUT, JSON.stringify({ web: WEB, at: new Date().toISOString(), seeded: { ...seeded, token: seeded.token ? "(redacted)" : null }, results }, null, 1));
console.log(`wrote ${OUT}`);
