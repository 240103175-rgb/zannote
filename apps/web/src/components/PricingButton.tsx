"use client";

import { useState } from "react";
import { api, errorText } from "@/lib/api/client";
import { safeCheckoutUrl } from "@/lib/checkout";
import { useT } from "@/lib/i18n/client";

/** Starts checkout for a paid plan; guests go through sign-up first and land on checkout after. */
export function PricingButton({ plan, label, quiet = false }: { plan: "pro" | "team"; label?: string; quiet?: boolean }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function reserve() {
    setBusy(true);
    setMsg(null);
    const utm = new URLSearchParams(window.location.search).get("utm_source");
    const { data, error, response } = await api.POST("/v1/billing/checkout", {
      body: { plan, utm_source: utm },
    }).catch(() => ({ data: undefined, error: undefined, response: { status: 0 } as Response }));
    if (response.status === 401) {
      window.location.href = `/register?intent=${plan}${utm ? `&utm_source=${encodeURIComponent(utm)}` : ""}`;
      return;
    }
    const target = data ? safeCheckoutUrl(data.checkout_url, window.location.origin) : null;
    if (target) {
      window.location.assign(target);
      return;
    }
    setMsg(data ? t("tier.badUrl") : errorText(error));
    setBusy(false);
  }

  return (
    <>
      <button className={quiet ? "btn btn-quiet" : "btn"} onClick={reserve} disabled={busy} aria-busy={busy} data-testid={`checkout-${plan}`}>
        {busy ? t("tier.opening") : label ?? (plan === "pro" ? t("tier.getPro") : t("tier.getTeam"))}
      </button>
      {msg && <p className="error" role="alert">{msg}</p>}
    </>
  );
}
