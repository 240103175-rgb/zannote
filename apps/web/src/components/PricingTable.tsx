"use client";

import Link from "next/link";
import { RANK, type PlanId } from "@/lib/plans";
import { useTiers } from "@/lib/usePlans";
import { useSession } from "@/lib/useMe";
import { useT } from "@/lib/i18n/client";
import { PricingButton } from "./PricingButton";
import styles from "@/app/landing.module.css";

/** Three plans; knows the visitor's current plan, so every button does the right thing. */
export function PricingTable({ level = 3 }: { level?: 2 | 3 }) {
  const H = `h${level}` as const;
  const { me, loading } = useSession();
  const current = me?.plan ?? null;
  const tiers = useTiers();
  const { t: tr } = useT();

  return (
    <div className={styles.tiers}>
      {tiers.map((t) => {
        const isCurrent = current === t.plan;
        return (
          <div key={t.plan} className={styles.tier} data-plan={t.plan} data-current={isCurrent || undefined}>
            <H className={styles.tierName}>
              {t.name} {isCurrent && <span className={styles.currentBadge}>{tr("tier.current")}</span>}
            </H>
            <p className={styles.price}>{t.price}</p>
            <p className="muted">{t.note}</p>
            <ul>{t.items.map((i) => <li key={i}>{i}</li>)}</ul>
            <TierAction plan={t.plan} name={t.name} current={current} loading={loading} signedIn={Boolean(me)} />
          </div>
        );
      })}
    </div>
  );
}

function TierAction({ plan, name, current, loading, signedIn }: {
  plan: PlanId; name: string; current: PlanId | null; loading: boolean; signedIn: boolean;
}) {
  const { t } = useT();
  if (loading) return <span className="btn btn-quiet" aria-hidden="true" style={{ visibility: "hidden" }}>…</span>;
  if (current === plan) {
    return (
      <Link href={plan === "free" ? "/app" : "/app/account#billing"} className="btn btn-quiet" data-testid={`current-${plan}`}>
        {plan === "free" ? t("tier.openNotebooks") : t("dash.manage")}
      </Link>
    );
  }
  if (plan === "free") {
    return (
      <Link href={signedIn ? "/app/account#billing" : "/register?utm_content=pricing_free"} className="btn btn-quiet" data-testid="start-free">
        {signedIn ? t("tier.toFree") : t("tier.startFree")}
      </Link>
    );
  }
  const downgrade = current !== null && RANK[current] > RANK[plan];
  return <PricingButton plan={plan} quiet={plan === "team"} label={downgrade ? t("tier.switchTo", { name }) : undefined} />;
}
