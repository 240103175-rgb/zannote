"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { PLAN_RU, api, formatDate, type Subscription } from "@/lib/api/client";
import styles from "../checkout/checkout.module.css";

export default function Success() {
  const [sub, setSub] = useState<Subscription | null>(null);
  const [tries, setTries] = useState(0);

  // with a real payment provider the webhook may arrive a few seconds after the redirect
  useEffect(() => {
    api.GET("/v1/billing/subscription").then(({ data }) => {
      setSub(data ?? null);
      if (data?.plan === "free" && tries < 10) setTimeout(() => setTries((t) => t + 1), 2000);
    });
  }, [tries]);

  const active = sub && sub.plan !== "free";
  return (
    <>
      <SiteHeader />
      <main id="main" className={`wrap ${styles.page}`} style={{ maxWidth: 620 }}>
        <div className={styles.summary} style={{ textAlign: "center", justifyItems: "center", padding: 40 }}>
          <div style={{ fontSize: 48 }} aria-hidden="true">{active ? "✅" : "⏳"}</div>
          <h1 data-testid="success-title">{active ? `Тариф ${PLAN_RU[sub.plan]} подключён` : "Подтверждаем оплату…"}</h1>
          <p className="muted">
            {active
              ? `Новые лимиты уже действуют. Следующее списание — ${formatDate(sub.current_period_end)}. Квитанция — в разделе «Тариф и оплата».`
              : "Обычно это занимает несколько секунд. Страница обновится сама."}
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
            <Link className="btn" href="/app" data-testid="to-notebooks">Перейти к блокнотам</Link>
            <Link className="btn btn-quiet" href="/app/account#billing">Тариф и оплата</Link>
          </div>
        </div>
      </main>
    </>
  );
}
