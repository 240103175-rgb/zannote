"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type User } from "./api/client";
import { adoptAccountLang } from "./i18n/client";

const HINT = "zn_signed_in";

/**
 * The API sets a non-secret `zn_signed_in=1` cookie next to the HttpOnly session. Without it
 * nobody is signed in, so guests never trigger a 401 round trip on public pages.
 */
export function hasSessionHint(): boolean {
  return typeof document !== "undefined" && document.cookie.split("; ").some((c) => c === `${HINT}=1`);
}

/** The session behind a hint has ended (expired, signed out elsewhere): drop the stale hint. */
function clearSessionHint(): void {
  const host = window.location.hostname;
  const parent = host.split(".").slice(-2).join(".");
  for (const domain of ["", `; domain=${host}`, `; domain=${parent}`]) {
    document.cookie = `${HINT}=; Max-Age=0; path=/${domain}`;
  }
}

function toLogin(): void {
  const here = window.location.pathname + window.location.search;
  window.location.href = `/login?next=${encodeURIComponent(here)}`;
}

/** Signed-in pages: redirects to /login (and back here afterwards) when there is no session. */
export function useMe(): { me: User | null; loading: boolean; reload: () => Promise<void> } {
  const [me, setMe] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    if (!hasSessionHint()) return toLogin();
    const { data, response } = await api.GET("/v1/me");
    if (response.status === 401) {
      clearSessionHint();
      return toLogin();
    }
    // a new device opens in the language chosen on the account (#323)
    if (data && adoptAccountLang(data.ui_lang)) return;
    setMe(data ?? null);
    setLoading(false);
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { me, loading, reload };
}

/** Public pages: who is signed in, if anyone. Never redirects. */
export function useSession(): { me: User | null; loading: boolean } {
  const [me, setMe] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!hasSessionHint()) {
      setLoading(false);
      return;
    }
    api.GET("/v1/me")
      .then(({ data, response }) => {
        if (response.status === 401) clearSessionHint();
        if (data && adoptAccountLang(data.ui_lang)) return;
        setMe(data ?? null);
      })
      .catch(() => setMe(null))
      .finally(() => setLoading(false));
  }, []);
  return { me, loading };
}

export async function logout(): Promise<void> {
  await api.POST("/v1/auth/logout").catch(() => undefined);
  window.location.href = "/";
}
