"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import styles from "./Analytics.module.css";
import { fmtDate } from "@/lib/i18n/format";

type Stats = components["schemas"]["ReviewStatsOut"];
const RANGES = [7, 30, 90, 0] as const;
const SEV = ["critical", "high", "medium", "low"];

/** Horizontal bars with the number written next to each: the label carries the meaning, not colour. */
function Bars({ title, data, label, testid, tone }: {
  title: string; data: Record<string, number>; label: (k: string) => string; testid: string; tone?: boolean;
}) {
  const { t } = useT();
  const entries = Object.entries(data).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map(([, n]) => n));
  return (
    <section className={styles.card} data-testid={testid}>
      <h3>{title}</h3>
      {entries.length === 0 ? <p className="muted">{t("st.anEmpty")}</p> : (
        <ul className={styles.bars}>
          {entries.map(([k, n]) => (
            <li key={k}>
              <span className={styles.barLabel}>{label(k)}</span>
              <span className={styles.barTrack}><span className={styles.bar} data-sev={tone ? k : undefined} style={{ width: `${(100 * n) / max}%` }} /></span>
              <span className={styles.barN}>{n}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Activity({ perDay }: { perDay: [string, number][] }) {
  const { t, tag } = useT();
  const max = Math.max(1, ...perDay.map(([, n]) => n));
  return (
    <section className={styles.card} data-testid="an-activity">
      <h3>{t("st.anActivity")}</h3>
      {perDay.length === 0 ? <p className="muted">{t("st.anEmpty")}</p> : (
        <ol className={styles.columns} aria-label={t("st.anActivity")}>
          {perDay.slice(-30).map(([day, n]) => {
            const label = `${fmtDate(tag, day, { day: "numeric", month: "short" })}: ${n}`;
            return <li key={day} title={label} aria-label={label}><span style={{ height: `${(100 * n) / max}%` }} /></li>;
          })}
        </ol>
      )}
    </section>
  );
}

/**
 * Contract analytics from stored reviews only (#354). Every number comes from the API;
 * with no reviews in the period the cards say so instead of showing zeros as data.
 */
export function Analytics() {
  const { t } = useT();
  const [days, setDays] = useState<number>(30);
  const [s, setS] = useState<Stats | null>(null);
  useEffect(() => {
    void api.GET("/v1/reviews/stats", { params: { query: { days } } }).then(({ data }) => setS(data ?? null));
  }, [days]);
  const tiles: [Key, string | number][] = s ? [
    ["st.anTotal", s.total], ["st.anDone", s.done], ["st.anUnfinished", s.unfinished],
    ["st.anRate", s.completion_rate === null || s.completion_rate === undefined ? "—" : `${Math.round(s.completion_rate * 100)}%`],
    ["st.anAccepted", (s.by_decision.accepted ?? 0) + (s.by_decision.edited ?? 0)], ["st.anRejected", s.by_decision.dismissed ?? 0],
    ["st.anMonth", s.reviews_this_month], ["st.anTokens", s.ai_tokens.toLocaleString("ru-RU")],
  ] : [];
  return (
    <details className={styles.wrap} open data-testid="analytics">
      <summary><h2>{t("st.analytics")}</h2></summary>
      <div className={styles.head}>
        <label>{t("st.range")}{" "}
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} data-testid="an-range">
            {RANGES.map((d) => <option key={d} value={d}>{t(`st.range.${d}` as Key)}</option>)}
          </select>
        </label>
      </div>
      {s && (
        <>
          <dl className={styles.tiles}>
            {tiles.map(([k, v]) => <div key={k} data-testid={`an-${k.slice(5)}`}><dt>{t(k)}</dt><dd>{v}</dd></div>)}
          </dl>
          {s.total === 0 ? <p className="muted" data-testid="an-empty">{t("st.anEmpty")}</p> : (
            <div className={styles.grid}>
              <Bars title={t("st.anBySeverity")} data={Object.fromEntries(SEV.map((k) => [k, s.by_severity[k] ?? 0]))}
                label={(k) => t(`st.sev.${k}` as Key)} testid="an-severity" tone />
              <Bars title={t("st.anByCategory")} data={s.by_category} label={(k) => t(`st.cat.${k}` as Key)} testid="an-category" />
              <Bars title={t("st.anByType")} data={s.by_type} label={(k) => t(`st.type.${k}` as Key)} testid="an-type" />
              <Activity perDay={s.per_day as [string, number][]} />
            </div>
          )}
          <p className={styles.note}>{t("st.anNote")}</p>
        </>
      )}
    </details>
  );
}
