"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type User } from "./api/client";

/** Signed-in pages: redirects to /login (and back here afterwards) when there is no session. */
export function useMe(): { me: User | null; loading: boolean; reload: () => Promise<void> } {
  const [me, setMe] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    const { data, response } = await api.GET("/v1/me");
    if (response.status === 401) {
      const here = window.location.pathname + window.location.search;
      window.location.href = `/login?next=${encodeURIComponent(here)}`;
      return;
    }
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
    api.GET("/v1/me")
      .then(({ data }) => setMe(data ?? null))
      .catch(() => setMe(null))
      .finally(() => setLoading(false));
  }, []);
  return { me, loading };
}

export async function logout(): Promise<void> {
  await api.POST("/v1/auth/logout").catch(() => undefined);
  window.location.href = "/";
}
