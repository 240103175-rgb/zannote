"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { PLAN_RU, api, formatDate, type Subscription } from "@/lib/api/client";
import { Spinner } from "@/components/Skeleton";
import styles from "../checkout/checkout.module.css";

const MAX_TRIES = 10;

export default function Success() {
  const [sub, setSub] = useState<Subscription | null>(null);
  const [tries, setTries] = useState(0);

  // with a real payment provider the webhook may arrive a few seconds after the redirect
  useEffect(() => {
    api.GET("/v1/billing/subscription").then(({ data }) => {
      setSub(data ?? null);
      if (data?.plan === "free" && tries < MAX_TRIES) setTimeout(() => setTries((t) => t + 1), 2000);
    });
  }, [tries]);

  const active = sub && sub.plan !== "free";
  const gaveUp = !active && tries >= MAX_TRIES;
  return (
    <>
      <SiteHeader />
      <main id="main" className={`wrap ${styles.page}`} style={{ maxWidth: 620 }}>
        <div className={styles.summary} style={{ textAlign: "center", justifyItems: "center", padding: 40 }}>
          <div style={{ fontSize: 48, lineHeight: 1, color: "var(--sky)" }} aria-hidden="true">
            {active ? "✅" : gaveUp ? "🕓" : <Spinner size={44} />}
          </div>
          <h1 data-testid="success-title" role="status">{title(sub, gaveUp)}</h1>
          <p className="muted">
            {active
              ? `Новые лимиты уже действуют. Следующее списание — ${formatDate(sub.current_period_end)}. Квитанция — в разделе «Тариф и оплата».`
              : gaveUp
                ? "Платёжная система ещё не прислала подтверждение. Если деньги списались, тариф включится сам в течение нескольких минут — обновите страницу позже или напишите в поддержку."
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

function title(sub: Subscription | null, gaveUp: boolean): string {
  if (sub && sub.plan !== "free") return `Тариф ${PLAN_RU[sub.plan]} подключён`;
  return gaveUp ? "Оплата ещё обрабатывается" : "Подтверждаем оплату…";
}
