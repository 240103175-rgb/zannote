"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { api } from "../api/client";
import { LANG_COOKIE, LANG_TAG, isLang, makeT, makeTN, type Lang, type T, type TN } from "./core";

type Ctx = { lang: Lang; t: T; tn: TN; setLang: (l: Lang) => void; tag: string };
const I18n = createContext<Ctx | null>(null);

const YEAR = 60 * 60 * 24 * 365;

export function writeLangCookie(lang: Lang): void {
  document.cookie = `${LANG_COOKIE}=${lang}; Max-Age=${YEAR}; path=/; SameSite=Lax`;
}

export function readLangCookie(): Lang | null {
  const v = document.cookie.split("; ").find((c) => c.startsWith(`${LANG_COOKIE}=`))?.split("=")[1];
  return isLang(v) ? v : null;
}

function signedIn(): boolean {
  return document.cookie.split("; ").some((c) => c === "zn_signed_in=1");
}

/** Root provider: the server passes the language it rendered with (from the cookie). */
export function I18nProvider({ initial, children }: { initial: Lang; children: React.ReactNode }) {
  const [lang, setState] = useState<Lang>(initial);
  const router = useRouter();
  const setLang = useCallback((next: Lang) => {
    setState(next);
    writeLangCookie(next);
    document.documentElement.lang = next;
    // the account remembers it too, so another device opens in the same language
    if (signedIn()) void api.PATCH("/v1/me", { body: { ui_lang: next } }).catch(() => undefined);
    router.refresh(); // server-rendered parts re-render in the new language
  }, [router]);
  const value = useMemo(() => ({ lang, t: makeT(lang), tn: makeTN(lang), setLang, tag: LANG_TAG[lang] }), [lang, setLang]);
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}

/** Client components: `const { t, lang } = useT()`. Outside the provider (unit tests): Russian. */
export function useT(): Ctx {
  return useContext(I18n) ?? FALLBACK;
}

const FALLBACK: Ctx = { lang: "ru", t: makeT("ru"), tn: makeTN("ru"), setLang: () => undefined, tag: LANG_TAG.ru };

/**
 * After sign-in on a new device: the account's language wins over this browser's default.
 * Returns true when the page is about to reload in that language.
 */
export function adoptAccountLang(uiLang: string | null | undefined): boolean {
  if (!isLang(uiLang) || readLangCookie() === uiLang) return false;
  writeLangCookie(uiLang);
  window.location.reload();
  return true;
}
