"use client";

import { useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { nextOpen } from "@/lib/studio";
import type { Ctx } from "./Studio";
import { download, exportPath } from "./Toolbar";
import styles from "./Studio.module.css";

/**
 * Shown when every issue has a decision (#404). Every number is the server's `ReviewStats`,
 * the same the overview and the exports use. It never calls the contract "safe".
 */
export function Completion({ ctx }: { ctx: Ctx }) {
  const { t } = useT();
  const [hidden, setHidden] = useState(false);
  const st = ctx.review.stats;
  if (hidden || ctx.review.status !== "done" || st.issues === 0 || st.issues_open > 0) return null;
  const dec = st.by_decision;
  const rows: [Key, number, string][] = [
    ["cx.findings", st.findings, "findings"],
    ["cx.accepted", (dec.accepted ?? 0) + (dec.edited ?? 0), "accepted"],
    ["cx.rejected", dec.dismissed ?? 0, "rejected"],
    ["cx.deferred", dec.deferred ?? 0, "deferred"],
    ["cx.open", st.issues_open, "open"],
    ["cx.unverified", st.unverified, "unverified"],
  ];
  const reopen = () => {
    setHidden(true);
    const f = nextOpen(ctx.findings, null) ?? ctx.findings[0];
    if (f) ctx.select(f.id);
  };
  return (
    <section className={styles.completion} data-testid="review-complete" aria-labelledby="cx-title">
      <h2 id="cx-title">{t("cx.title")}</h2>
      <p className={styles.small}>{t("cx.lead")}</p>
      <dl className={styles.cxStats}>
        {rows.map(([label, n, id]) => (
          <div key={id} title={id === "unverified" ? t("cx.unverifiedTip") : undefined}>
            <dt>{t(label)}</dt><dd data-testid={`cx-${id}`}>{n}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.cxActions}>
        <button type="button" className="btn" data-testid="cx-docx"
          onClick={() => void download(exportPath(ctx, "docx"), t("st.exportFailed"))}>{t("cx.docx")}</button>
        <button type="button" className="btn btn-quiet" data-testid="cx-report"
          onClick={() => void download(exportPath(ctx, "report_pdf"), t("st.exportFailed"))}>{t("cx.report")}</button>
        <button type="button" className="btn btn-quiet" data-testid="cx-compare" onClick={() => ctx.setView("side")}>{t("cx.compare")}</button>
        <Link className="btn btn-quiet" href="/app/contracts" data-testid="cx-contracts">{t("cx.contracts")}</Link>
        <button type="button" className="btn btn-quiet" data-testid="cx-reopen" onClick={reopen}>{t("cx.reopen")}</button>
      </div>
      <p className={styles.small}>{t("cx.source")}</p>
    </section>
  );
}
