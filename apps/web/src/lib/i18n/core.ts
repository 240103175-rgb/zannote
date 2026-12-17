/** Interface language (#323). Dictionaries are flat `key -> text`; `{name}` is a placeholder. */
import { MESSAGES } from "./messages";
import { fmtNumber } from "./format";

export type Lang = "kk" | "ru" | "en";
export type Key = keyof typeof MESSAGES;
export type Vars = Record<string, string | number>;

export const LANGS: readonly Lang[] = ["kk", "ru", "en"];
export const DEFAULT_LANG: Lang = "ru";
export const LANG_COOKIE = "zn_lang";
export const LANG_SHORT: Record<Lang, string> = { kk: "Қаз", ru: "Рус", en: "Eng" };
export const LANG_NAME: Record<Lang, string> = { kk: "Қазақша", ru: "Русский", en: "English" };
/** BCP 47 tags for Intl date/number formatting. */
export const LANG_TAG: Record<Lang, string> = { kk: "kk-KZ", ru: "ru-RU", en: "en-GB" };

/** Each entry is [ru, kk, en]: the three texts sit together, so none can be forgotten. */
const COLUMN: Record<Lang, 0 | 1 | 2> = { ru: 0, kk: 1, en: 2 };

export function isLang(x: unknown): x is Lang {
  return x === "kk" || x === "ru" || x === "en";
}

/** Text for `key` in `lang`; a missing text falls back to Russian, then to the key itself. */
export function translate(lang: Lang, key: Key, vars?: Vars): string {
  const entry = MESSAGES[key] as readonly string[] | undefined;
  const raw = entry?.[COLUMN[lang]] || entry?.[0] || key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

export type T = (key: Key, vars?: Vars) => string;
/** "5 блокнотов" / "5 блокнот" / "5 notebooks": the key holds forms split by "|". */
export type TN = (key: Key, n: number) => string;

export function makeT(lang: Lang): T {
  return (key, vars) => translate(lang, key, vars);
}

export function formatNumber(lang: Lang, n: number): string {
  return fmtNumber(LANG_TAG[lang], n);
}

/** Count + the right word form. ru: one|few|many; en: one|other; kk: one form (no agreement). */
export function countText(lang: Lang, key: Key, n: number): string {
  const forms = translate(lang, key).split("|");
  const i = lang === "ru" ? pluralForm("ru", n) : lang === "en" && n !== 1 ? 1 : 0;
  return `${formatNumber(lang, n)} ${forms[Math.min(i, forms.length - 1)]}`;
}

export function makeTN(lang: Lang): TN {
  return (key, n) => countText(lang, key, n);
}

/** Russian-style plural picker that also serves kk/en: forms = [one, few, many]. */
export function pluralForm(lang: Lang, n: number): 0 | 1 | 2 {
  if (lang !== "ru") return n === 1 ? 0 : 2;
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 0;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 1;
  return 2;
}

/** The language from a `zn_lang` cookie value; Russian until the visitor picks one. */
export function pickLang(cookie: string | undefined): Lang {
  return isLang(cookie) ? cookie : DEFAULT_LANG;
}
