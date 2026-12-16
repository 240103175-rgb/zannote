"use client";

import type { Usage } from "@/lib/api/client";
import { formatNumber } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/client";
import { Loading, Skeleton } from "./Skeleton";
import styles from "./ui.module.css";

/** Three progress bars: questions, contract reviews and notebooks used this month. */
export function UsageMeters({ usage }: { usage: Usage }) {
  const { t, lang } = useT();
  const rows: [string, number, number][] = [
    [t("use.questions"), usage.questions_used, usage.questions_limit],
    [t("use.reviews"), usage.reviews_used ?? 0, usage.reviews_limit ?? 0],
    [t("use.notebooks"), usage.notebooks_used, usage.notebooks_limit],
  ];
  return (
    <div className={styles.meters} data-testid="usage">
      {rows.map(([label, used, limit]) => {
        const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
        return (
          <div key={label} className={styles.meter}>
            <div className={styles.meterLabel}><span>{label}</span><span>{t("use.of", { used, limit: formatNumber(lang, limit) })}</span></div>
            <div className={styles.bar} data-full={used >= limit} role="progressbar" aria-label={label}
              aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit}>
              <i style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** The same three meters as grey bars, while usage loads. */
export function MetersSkeleton() {
  const { t } = useT();
  return (
    <Loading label={t("use.loading")} className={styles.meters}>
      {[0, 1, 2].map((i) => (
        <div key={i} className={styles.meter}>
          <Skeleton w={`${70 - i * 12}%`} h={13} />
          <Skeleton h={8} r={999} />
        </div>
      ))}
    </Loading>
  );
}
