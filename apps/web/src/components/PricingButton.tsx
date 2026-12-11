"use client";

import { useState } from "react";
import { api, errorText } from "@/lib/api/client";
import { safeCheckoutUrl } from "@/lib/checkout";

/** Fake-door + real checkout: logs intent, then sends the user to Polar checkout. */
export function PricingButton({ plan }: { plan: "pro" | "team" }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function reserve() {
    setBusy(true);
    setMsg(null);
    const utm = new URLSearchParams(window.location.search).get("utm_source");
    const { data, error, response } = await api.POST("/v1/billing/checkout", {
      body: { plan, utm_source: utm },
    });
    if (response.status === 401) {
      window.location.href = `/login?next=/&intent=${plan}`;
      return;
    }
    const target = data ? safeCheckoutUrl(data.checkout_url, window.location.origin) : null;
    if (target) {
      window.location.assign(target);
      return;
    }
    setMsg(data ? "Не удалось открыть оплату: неожиданный адрес" : errorText(error));
    setBusy(false);
  }

  return (
    <>
      <button className="btn" onClick={reserve} disabled={busy} data-testid={`checkout-${plan}`}>
        {busy ? "Открываем оплату…" : plan === "pro" ? "Подключить Pro" : "Подключить для команды"}
      </button>
      {msg && <p className="error" role="alert">{msg}</p>}
    </>
  );
}
