"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import { Loading, Skeleton } from "@/components/Skeleton";
import { api, type Review } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import styles from "./contracts.module.css";

const sum = (o: Record<string, number>, keys: string[]) => keys.reduce((n, k) => n + (o[k] ?? 0), 0);

function Risks({ r }: { r: Review }) {
  const { t } = useT();
  if (r.status !== "done") {
    return <>{t(r.status === "failed" ? "st.stage.failed" : "st.stage.queued")}</>;
  }
  const sev = r.by_severity ?? {};
  const risks = sum(sev, ["critical", "high", "medium", "low"]);
  return (
    <span className={styles.risk} data-zero={risks === 0 || undefined}>
      {risks}{(sev.critical ?? 0) > 0 && <> · {t("st.sev.critical")}: {sev.critical}</>}
    </span>
  );
}

function Row({ r, tag }: { r: Review; tag: string }) {
  const { t } = useT();
  const dec = r.by_decision ?? {};
  const all = Object.values(dec).reduce((a, b) => a + b, 0);
  return (
    <tr data-testid="contract-row">
      <td><Link href={`/app/n/${r.notebook_id}/review/${r.id}`} data-content>{r.source_title}</Link></td>
      <td data-content>{r.notebook_title}</td>
      <td>{t(`st.type.${r.contract_type ?? "other"}` as Key)}</td>
      <td><Risks r={r} /></td>
      <td>{all ? `${all - (dec.open ?? 0)} / ${all}` : "—"}</td>
      <td>{new Date(r.created_at).toLocaleDateString(tag)}</td>
    </tr>
  );
}

/** Contracts dashboard (#348): every review across the user's notebooks, with real counters. */
export default function ContractsPage() {
  const { t, tag } = useT();
  const [items, setItems] = useState<Review[] | null>(null);
  useEffect(() => {
    void api.GET("/v1/reviews", { params: { query: { limit: 100 } } }).then(({ data }) => setItems(data?.items ?? []));
  }, []);
  return (
    <>
      <SiteHeader right={<UserMenu extra={<Link href="/app" className="hide-sm">{t("ws.all")}</Link>} />} />
      <main id="main" className={`wrap ${styles.page}`}>
        <h1>{t("st.contracts")}</h1>
        <p className="muted">{t("st.contractsLead")}</p>
        {items === null ? (
          <Loading label={t("st.loading")} style={{ display: "grid", gap: 10 }}>
            {[0, 1, 2].map((i) => <Skeleton key={i} w="100%" h={48} />)}
          </Loading>
        ) : items.length === 0 ? (
          <p className={styles.empty} data-testid="contracts-empty">{t("st.contractsEmpty")}</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table} data-testid="contracts-table">
              <thead>
                <tr>
                  <th>{t("st.colContract")}</th>
                  <th>{t("st.colNotebook")}</th>
                  <th>{t("st.typeLabel")}</th>
                  <th>{t("st.colRisks")}</th>
                  <th>{t("st.colProgress")}</th>
                  <th>{t("st.colDate")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => <Row key={r.id} r={r} tag={tag} />)}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </>
  );
}
