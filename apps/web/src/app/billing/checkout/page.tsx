"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import { api, errorText, formatDate, formatKzt, type Subscription } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import type { T } from "@/lib/i18n/core";
import { useTiers } from "@/lib/usePlans";
import { cardBrand, formatCard, luhnValid, validExpiry } from "@/lib/card";
import { useMe } from "@/lib/useMe";
import { PricingButton } from "@/components/PricingButton";
import styles from "./checkout.module.css";

export default function Checkout() {
  const { me } = useMe();
  const { t, tag } = useT();
  const [plan, setPlan] = useState<"pro" | "team">("pro");
  const [sub, setSub] = useState<Subscription | null>(null);
  const [number, setNumber] = useState("");
  const [exp, setExp] = useState("");
  const [cvc, setCvc] = useState("");
  const [holder, setHolder] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("plan");
    setPlan(p === "team" ? "team" : "pro");
    api.GET("/v1/billing/subscription").then(({ data }) => setSub(data ?? null));
  }, []);

  const tiers = useTiers();
  const tier = useMemo(() => tiers.find((x) => x.plan === plan)!, [plan, tiers]);
  const digits = number.replace(/\D/g, "");
  const brand = cardBrand(digits);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!luhnValid(digits)) return setErr(t("pay.errNumber"));
    if (!validExpiry(exp)) return setErr(t("pay.errExpiry"));
    if (!/^\d{3,4}$/.test(cvc)) return setErr(t("pay.errCvc"));
    setBusy(true);
    // the full card number never leaves the browser: test mode needs only the last 4 digits
    const { data, error } = await api.POST("/v1/billing/fake-checkout/confirm", {
      body: { plan, card_last4: digits.slice(-4) },
    });
    if (error || !data) {
      setBusy(false);
      return setErr(errorText(error));
    }
    window.location.assign(`/billing/success?plan=${plan}`);
  }

  function fillTestCard() {
    setNumber("4242 4242 4242 4242");
    setExp("12/30");
    setCvc("123");
    setHolder(me?.display_name?.toUpperCase() ?? "TEST USER");
  }

  const realMode = sub !== null && sub.payment_mode !== "fake";
  const renewing = sub !== null && sub.plan === plan;

  return (
    <>
      <SiteHeader right={<UserMenu me={me} />} />
      <main id="main" className={`wrap ${styles.page}`}>
        <Link href="/pricing" className={styles.back}>{t("pay.allPlans")}</Link>
        <div className={styles.grid}>
          <section className={styles.summary} aria-labelledby="order-h">
            <h1 id="order-h">{t("pay.title", { name: tier.name })}</h1>
            <div className={styles.switcher} role="radiogroup" aria-label={t("pay.plan")}>
              {(["pro", "team"] as const).map((p) => (
                <button key={p} type="button" role="radio" aria-checked={plan === p} onClick={() => setPlan(p)}
                  data-testid={`pick-${p}`}>
                  <strong>{t(`plan.${p}`)}</strong>
                  <span>{tiers.find((x) => x.plan === p)!.price}</span>
                </button>
              ))}
            </div>
            <ul className={styles.features}>{tier.items.map((i) => <li key={i}>{i}</li>)}</ul>
            <dl className={styles.total}>
              <div><dt>{t("pay.month", { name: tier.name })}</dt><dd>{formatKzt(tier.priceKzt)}</dd></div>
              <div><dt>{t("pay.vat")}</dt><dd>{t("pay.noVat")}</dd></div>
              <div className={styles.sum}><dt>{t("pay.today")}</dt><dd>{formatKzt(tier.priceKzt)}</dd></div>
            </dl>
            <p className="muted" style={{ fontSize: "0.85rem" }}>{renewNote(renewing ? sub : null, tier.name, t, tag)}</p>
          </section>

          <section className={styles.payment} aria-labelledby="pay-h">
            <h2 id="pay-h">{t("pay.card")}</h2>
            {realMode ? (
              <ProviderPay plan={plan} ready={sub.payments_ready ?? true} />
            ) : (
              <>
                <div className={styles.testBanner} role="note">
                  <strong>{t("pay.testMode")}</strong> {t("pay.testNote")}
                  <button type="button" onClick={fillTestCard} data-testid="fill-test-card">{t("pay.fillTest")}</button>
                </div>
                <form onSubmit={pay} className={styles.form}>
                  <div>
                    <label htmlFor="cc">{t("pay.number")}</label>
                    <div className={styles.ccRow}>
                      <input id="cc" inputMode="numeric" autoComplete="off" required value={number}
                        onChange={(e) => setNumber(formatCard(e.target.value))} placeholder="0000 0000 0000 0000"
                        data-testid="cc-number" />
                      {brand && <span className={styles.brand}>{brand}</span>}
                    </div>
                  </div>
                  <div className={styles.two}>
                    <div>
                      <label htmlFor="exp">{t("pay.expiry")}</label>
                      <input id="exp" inputMode="numeric" autoComplete="off" required value={exp} placeholder={t("pay.expiryPh")}
                        onChange={(e) => setExp(formatExp(e.target.value))} data-testid="cc-exp" />
                    </div>
                    <div>
                      <label htmlFor="cvc">CVC</label>
                      <input id="cvc" inputMode="numeric" autoComplete="off" required value={cvc} maxLength={4} placeholder="123"
                        onChange={(e) => setCvc(e.target.value.replace(/\D/g, "").slice(0, 4))} data-testid="cc-cvc" />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="holder">{t("pay.holder")}</label>
                    <input id="holder" autoComplete="off" value={holder} placeholder="AIGERIM SERIKOVA"
                      onChange={(e) => setHolder(e.target.value.toUpperCase())} />
                  </div>
                  {err && <p className="error" role="alert" data-testid="pay-error">{err}</p>}
                  <button className="btn" type="submit" disabled={busy || !me} aria-busy={busy} data-testid="pay">
                    {busy ? t("pay.paying") : t("pay.pay", { sum: formatKzt(tier.priceKzt) })}
                  </button>
                  <p className={styles.secure}>{t("pay.secure1")} <Link href="/terms">{t("pay.terms")}</Link>.</p>
                </form>
              </>
            )}
          </section>
        </div>
      </main>
    </>
  );
}

function formatExp(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
}

function renewNote(sub: Subscription | null, name: string, t: T, tag: string): string {
  if (sub?.current_period_end) return t("pay.renewing", { name, date: formatDate(sub.current_period_end, tag) });
  return t("pay.monthly");
}

/** Real payment mode (#292): open the provider's secure page from here, no dead end. */
function ProviderPay({ plan, ready }: { plan: "pro" | "team"; ready: boolean }) {
  const { t } = useT();
  if (!ready) {
    return (
      <div className={styles.testBanner} role="note" data-testid="payments-off">
        <strong>{t("pay.offTitle")}</strong> {t("pay.offText")} <a href="mailto:support@zannote.kz">support@zannote.kz</a>.
      </div>
    );
  }
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <p>{t("pay.polar")}</p>
      <PricingButton plan={plan} label={t("pay.go")} />
    </div>
  );
}
