"use client";

import { use, useEffect, useState } from "react";
import { api, errorText } from "@/lib/api/client";

export default function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api.POST("/v1/share-links/{token}/accept", { params: { path: { token } } }).then(({ data, error, response }) => {
      if (response.status === 401) window.location.href = `/login?next=/join/${token}`;
      else if (data) window.location.href = `/app/n/${data.id}`;
      else setErr(errorText(error));
    });
  }, [token]);
  return <main className="wrap" style={{ paddingTop: 56 }}>{err ? <p className="error">{err}</p> : <p className="muted">Открываем блокнот…</p>}</main>;
}
