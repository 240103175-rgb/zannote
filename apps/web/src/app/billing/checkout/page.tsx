"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import { PLAN_RU, api, errorText, formatDate, formatKzt, type Subscription } from "@/lib/api/client";
import { useTiers } from "@/lib/usePlans";
import { cardBrand, formatCard, luhnValid, validExpiry } from "@/lib/card";
import { useMe } from "@/lib/useMe";
import { PricingButton } from "@/components/PricingButton";
import styles from "./checkout.module.css";

export default function Checkout() {
  const { me } = useMe();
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
  const tier = useMemo(() => tiers.find((t) => t.plan === plan)!, [plan, tiers]);
  const digits = number.replace(/\D/g, "");
  const brand = cardBrand(digits);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!luhnValid(digits)) return setErr("Номер карты введён с ошибкой.");
    if (!validExpiry(exp)) return setErr("Проверьте срок действия карты (ММ/ГГ).");
    if (!/^\d{3,4}$/.test(cvc)) return setErr("CVC — 3 цифры на обороте карты.");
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
        <Link href="/pricing" className={styles.back}>← Все тарифы</Link>
        <div className={styles.grid}>
          <section className={styles.summary} aria-labelledby="order-h">
            <h1 id="order-h">Оплата тарифа {tier.name}</h1>
            <div className={styles.switcher} role="radiogroup" aria-label="Тариф">
              {(["pro", "team"] as const).map((p) => (
                <button key={p} type="button" role="radio" aria-checked={plan === p} onClick={() => setPlan(p)}
                  data-testid={`pick-${p}`}>
                  <strong>{PLAN_RU[p]}</strong>
                  <span>{tiers.find((t) => t.plan === p)!.price}</span>
                </button>
              ))}
            </div>
            <ul className={styles.features}>{tier.items.map((i) => <li key={i}>{i}</li>)}</ul>
            <dl className={styles.total}>
              <div><dt>Тариф {tier.name}, 1 месяц</dt><dd>{formatKzt(tier.priceKzt)}</dd></div>
              <div><dt>НДС</dt><dd>не облагается</dd></div>
              <div className={styles.sum}><dt>К оплате сегодня</dt><dd>{formatKzt(tier.priceKzt)}</dd></div>
            </dl>
            <p className="muted" style={{ fontSize: "0.85rem" }}>{renewNote(renewing ? sub : null, tier.name)}</p>
          </section>

          <section className={styles.payment} aria-labelledby="pay-h">
            <h2 id="pay-h">Карта</h2>
            {realMode ? (
              <ProviderPay plan={plan} ready={sub.payments_ready ?? true} />
            ) : (
              <>
                <div className={styles.testBanner} role="note">
                  <strong>Тестовый режим.</strong> Деньги не списываются, полный номер карты не отправляется на сервер.
                  <button type="button" onClick={fillTestCard} data-testid="fill-test-card">Подставить тестовую карту</button>
                </div>
                <form onSubmit={pay} className={styles.form}>
                  <div>
                    <label htmlFor="cc">Номер карты</label>
                    <div className={styles.ccRow}>
                      <input id="cc" inputMode="numeric" autoComplete="off" required value={number}
                        onChange={(e) => setNumber(formatCard(e.target.value))} placeholder="0000 0000 0000 0000"
                        data-testid="cc-number" />
                      {brand && <span className={styles.brand}>{brand}</span>}
                    </div>
                  </div>
                  <div className={styles.two}>
                    <div>
                      <label htmlFor="exp">Срок действия</label>
                      <input id="exp" inputMode="numeric" autoComplete="off" required value={exp} placeholder="ММ/ГГ"
                        onChange={(e) => setExp(formatExp(e.target.value))} data-testid="cc-exp" />
                    </div>
                    <div>
                      <label htmlFor="cvc">CVC</label>
                      <input id="cvc" inputMode="numeric" autoComplete="off" required value={cvc} maxLength={4} placeholder="123"
                        onChange={(e) => setCvc(e.target.value.replace(/\D/g, "").slice(0, 4))} data-testid="cc-cvc" />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="holder">Имя на карте</label>
                    <input id="holder" autoComplete="off" value={holder} placeholder="AIGERIM SERIKOVA"
                      onChange={(e) => setHolder(e.target.value.toUpperCase())} />
                  </div>
                  {err && <p className="error" role="alert" data-testid="pay-error">{err}</p>}
                  <button className="btn" type="submit" disabled={busy || !me} aria-busy={busy} data-testid="pay">
                    {busy ? "Проводим оплату…" : `Оплатить ${formatKzt(tier.priceKzt)}`}
                  </button>
                  <p className={styles.secure}>🔒 Соединение защищено. Нажимая «Оплатить», вы соглашаетесь с <Link href="/terms">условиями</Link>.</p>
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

function renewNote(sub: Subscription | null, name: string): string {
  if (sub?.current_period_end) {
    return `Сейчас у вас уже ${name} до ${formatDate(sub.current_period_end)}. Оплата продлит его на 30 дней с сегодняшнего дня.`;
  }
  return "Подписка продлевается каждый месяц. Отменить можно в любой момент в разделе «Тариф и оплата».";
}

/** Real payment mode (#292): open the provider's secure page from here, no dead end. */
function ProviderPay({ plan, ready }: { plan: "pro" | "team"; ready: boolean }) {
  if (!ready) {
    return (
      <div className={styles.testBanner} role="note" data-testid="payments-off">
        <strong>Оплата картой пока не подключена.</strong> Тариф не изменится, деньги не списываются.
        Нужен платный тариф — напишите на <a href="mailto:support@zannote.kz">support@zannote.kz</a>.
      </div>
    );
  }
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <p>Оплата проходит на защищённой странице платёжной системы Polar. Тариф включится, как только она подтвердит платёж.</p>
      <PricingButton plan={plan} label="Перейти к оплате" />
    </div>
  );
}
