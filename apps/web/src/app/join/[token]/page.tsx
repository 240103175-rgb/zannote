"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { api, errorText } from "@/lib/api/client";
import { hasSessionHint } from "@/lib/useMe";
import { Spinner } from "@/components/Skeleton";

/** Invite link: a signed-in user joins at once; a guest registers (or logs in) and comes back here. */
export default function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    // most invitees are new users, so a guest starts on the register tab; it links to login with the same `next`
    const toAuth = () => window.location.replace(`/register?next=${encodeURIComponent(`/join/${token}`)}`);
    if (!hasSessionHint()) return toAuth();
    api.POST("/v1/share-links/{token}/accept", { params: { path: { token } } })
      .then(({ data, error, response }) => {
        if (response.status === 401) toAuth();
        else if (data) window.location.replace(`/app/n/${data.id}`);
        else setErr(errorText(error));
      })
      .catch(() => setErr("Не удалось связаться с сервером. Проверьте интернет и обновите страницу."));
  }, [token]);
  return (
    <>
      <SiteHeader />
      <main id="main" className="wrap" style={{ paddingTop: 56, maxWidth: 560 }}>
        {err ? (
          <>
            <h1 style={{ fontSize: "var(--t-lg)" }}>Не получилось открыть блокнот</h1>
            <p className="error" role="alert" data-testid="join-error">{err}</p>
            <p className="muted">Попросите владельца блокнота прислать новую ссылку. <Link href="/app">Мои блокноты</Link></p>
          </>
        ) : (
          <p className="muted" role="status" style={{ display: "flex", alignItems: "center", gap: 10, fontSize: "var(--t-md)" }}>
            <Spinner /> Открываем общий блокнот…
          </p>
        )}
      </main>
    </>
  );
}
