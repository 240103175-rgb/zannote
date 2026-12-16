import { expect, type Page } from "@playwright/test";
import { MESSAGES } from "../src/lib/i18n/messages";
import { makeT, makeTN, type Lang, type T, type TN } from "../src/lib/i18n/core";
import { PASSWORD } from "./auth";

/** Texts exactly as the app renders them, from the same dictionaries (#336). */
export function texts(lang: Lang): { t: T; tn: TN } {
  return { t: makeT(lang), tn: makeTN(lang) };
}

const CYRILLIC = /[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]/;
const COL = { ru: 0, kk: 1, en: 2 } as const;

/**
 * Russian interface texts that have their own text in `lang`: seeing one on a kk/en page is a
 * leak. Plural forms and the pieces around {placeholders} count too; a piece that the target
 * language itself uses somewhere (e.g. «блокнот» in Kazakh) is not evidence and is left out.
 */
function russianOnly(lang: "kk" | "en"): string[] {
  const own = Object.values(MESSAGES).map((e) => (e as readonly string[])[COL[lang]] ?? "").join("\n");
  const out = new Set<string>();
  for (const e of Object.values(MESSAGES) as (readonly string[])[]) {
    const [ru, other] = [e[0] ?? "", e[COL[lang]] ?? ""];
    if (!ru || ru === other) continue;
    for (const piece of ru.split(/\{\w+\}|\|/)) {
      const p = piece.trim();
      if (p.length >= 5 && CYRILLIC.test(p) && !own.includes(p)) out.add(p);
    }
  }
  return [...out];
}
const RU_ONLY = { kk: russianOnly("kk"), en: russianOnly("en") };

/**
 * Everything the interface itself says on the page: text, placeholders, aria-labels, titles.
 * Content is left out: anything under [data-content] (laws, answers, contracts, document and
 * law titles) and anything in another language on purpose (`lang` attribute: each language named in its own script).
 */
async function interfaceText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const root = document.body.cloneNode(true) as HTMLElement;
    // content also shows up inside interface strings («Удалить «Трудовой кодекс»?», aria-labels):
    // remember every piece of it, so it can be cut out of those strings too
    const content = new Set<string>();
    root.querySelectorAll("[data-content]").forEach((el) => {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const v = (n.textContent ?? "").replace(/\s+/g, " ").trim();
        if (v.length >= 3) content.add(v);
      }
    });
    root.querySelectorAll("script, style, template, noscript, [data-content], [hidden], [lang]:not(html)")
      .forEach((el) => el.remove());
    const attrs = [...root.querySelectorAll("[placeholder], [aria-label], [title], [alt]")]
      .flatMap((el) => ["placeholder", "aria-label", "title", "alt"].map((a) => el.getAttribute(a) ?? ""));
    let text = [root.textContent ?? "", ...attrs].join("\n").replace(/\s+/g, " ");
    for (const c of [...content].sort((a, b) => b.length - a.length)) text = text.split(c).join(" ");
    return text;
  });
}

/** Fails with the offending fragments if a Russian interface text shows on a kk/en page. */
export async function expectNoRussian(page: Page, lang: Lang, where: string): Promise<void> {
  if (lang === "ru") return;
  await page.waitForLoadState("networkidle");
  const text = await interfaceText(page);
  const leaks = RU_ONLY[lang].filter((p) => text.includes(p));
  if (lang === "en") {
    for (const m of text.matchAll(/[^\s]*[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі][^\s]*(?:\s+[^\s]*[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі][^\s]*){0,4}/g)) {
      leaks.push(m[0]);
    }
  }
  expect([...new Set(leaks)], `Russian on the ${lang} ${where}`).toEqual([]);
}

/** The language cookie, set before the first page as the visible switch would set it. */
export async function setLangCookie(page: Page, lang: Lang): Promise<void> {
  const base = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3000");
  await page.context().addCookies([{ name: "zn_lang", value: lang, domain: base.hostname, path: "/" }]);
}

/** A new account in `lang`: the cookie is set before the first page, as the switch would. */
export async function registerIn(page: Page, lang: Lang, prefix: string): Promise<string> {
  await setLangCookie(page, lang);
  const email = `${prefix}-${lang}-${Date.now()}-${Math.floor(Math.random() * 1e4)}@zannote.kz`;
  await page.goto("/register");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("auth-name").fill(lang === "kk" ? "Әйгерім" : "Aigerim");
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill(PASSWORD);
  await page.getByTestId("auth-password2").fill(PASSWORD);
  await page.getByTestId("auth-submit").click();
  await expect(page).toHaveURL(/\/app$/);
  return email;
}
