"use client";

import { useState } from "react";
import type { Finding } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { Dialog } from "@/components/Dialog";
import { ALL, progress, sevOf, type StudioFilter } from "@/lib/studio";
import { statusKey, type Ctx } from "./Studio";
import styles from "./Studio.module.css";

const SEV_CHIPS = ["all", "risks", "critical", "high", "medium", "low", "verify"] as const;
const DECISIONS = ["all", "open", "accepted", "edited", "dismissed", "deferred", "verify"] as const;
type BulkAction = "accepted" | "dismissed" | "deferred";

/** The clause label a person recognises: "п. 2.1" for a clause, the topic for a missing one. */
export function findingLabel(f: Finding, t: (k: Key) => string): string {
  if (f.kind === "missing") return t(`st.topic.${f.path}` as Key);
  return f.path.split(" > ").at(-1) ?? f.path;
}

function preview(f: Finding, t: (k: Key) => string): string {
  return f.kind === "missing" ? t("st.missingWhy") : f.clause_text.replace(/^\s*\d+(\.\d+)*\.?\s*/, "").slice(0, 110);
}

const BULK_LABEL: Record<BulkAction, Key> = { accepted: "st.bulkAccept", dismissed: "st.bulkDismiss", deferred: "st.bulkDefer" };

/** One decision for every open finding in the list, after a confirmation. */
function Bulk({ ctx, shown }: { ctx: Ctx; shown: Finding[] }) {
  const { t } = useT();
  const [asking, setAsking] = useState<BulkAction | null>(null);
  const open = shown.filter((f) => f.decision === "open");
  const withWording = open.filter((f) => f.suggestion);
  const ids = (a: BulkAction) => (a === "accepted" ? withWording : open).map((f) => f.id);
  return (
    <details className={styles.bulk} data-testid="studio-bulk">
      <summary>{t("st.bulk", { n: open.length })}</summary>
      <div className={styles.bulkBtns}>
        {withWording.length > 0 && (
          <button type="button" className="btn btn-quiet" onClick={() => setAsking("accepted")} data-testid="bulk-accept">
            {t(BULK_LABEL.accepted)} ({withWording.length})
          </button>
        )}
        <button type="button" className="btn btn-quiet" onClick={() => setAsking("deferred")} data-testid="bulk-defer">{t(BULK_LABEL.deferred)}</button>
        <button type="button" className="btn btn-quiet" onClick={() => setAsking("dismissed")} data-testid="bulk-dismiss">{t(BULK_LABEL.dismissed)}</button>
      </div>
      {asking && (
        <Dialog title={t(BULK_LABEL[asking])} onClose={() => setAsking(null)}>
          <p>{t("st.bulkAsk", { action: t(BULK_LABEL[asking]), n: ids(asking).length })}</p>
          <div className={styles.dialogBtns}>
            <button type="button" className="btn btn-quiet" onClick={() => setAsking(null)}>{t("st.cancel")}</button>
            <button type="button" className="btn" data-testid="bulk-confirm"
              onClick={() => { const a = asking; setAsking(null); void ctx.bulk(ids(a), a); }}>
              {t(BULK_LABEL[asking])}
            </button>
          </div>
        </Dialog>
      )}
    </details>
  );
}

export function NavList({ ctx, all, shown, filter, setFilter, selectedId, onSelect }: {
  ctx: Ctx; all: Finding[]; shown: Finding[]; filter: StudioFilter; setFilter: (f: StudioFilter) => void;
  selectedId: string | null; onSelect: (id: string) => void;
}) {
  const { t } = useT();
  const { decided, total } = progress(all);
  const open = shown.filter((f) => f.decision === "open");
  const filtered = JSON.stringify(filter) !== JSON.stringify(ALL);
  return (
    <nav className={styles.left} aria-label={t("st.nav")} data-print="hide">
      <input type="search" className={styles.search} placeholder={t("st.search")} aria-label={t("st.search")}
        value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} data-testid="studio-search" />
      <div className={styles.chips} role="group" aria-label={t("st.risks")}>
        {SEV_CHIPS.map((s) => (
          <button key={s} type="button" className={styles.chip} aria-pressed={filter.severity === s} data-sev={s}
            onClick={() => setFilter({ ...filter, severity: s })} data-testid={`studio-sev-${s}`}>
            {t(s === "all" ? "st.fltAll" : s === "risks" ? "st.risks" : (`st.sev.${s}` as Key))}
          </button>
        ))}
      </div>
      <div className={styles.filterRow}>
        <select value={filter.decision} aria-label={t("fd.yourCall")} data-testid="studio-status"
          onChange={(e) => setFilter({ ...filter, decision: e.target.value as StudioFilter["decision"] })}>
          {DECISIONS.map((d) => <option key={d} value={d}>{d === "all" ? t("st.anyStatus") : t(statusKey(d))}</option>)}
        </select>
        <select value={filter.kind} aria-label={t("st.fltClauses")} data-testid="studio-kind"
          onChange={(e) => setFilter({ ...filter, kind: e.target.value as StudioFilter["kind"] })}>
          <option value="all">{t("st.fltAll")}</option>
          <option value="clause">{t("st.fltClauses")}</option>
          <option value="missing">{t("st.fltMissing")}</option>
          <option value="bookmarked">{t("st.fltBookmarked")}</option>
        </select>
      </div>
      <div className={styles.progressLine}>
        <span>{t("st.ovDecided", { done: decided, total })}</span>
        <div className={styles.thin} aria-hidden><span style={{ width: `${total ? (100 * decided) / total : 0}%` }} /></div>
      </div>
      <ol className={styles.navList} data-testid="studio-list">
        {shown.map((f) => (
          <li key={f.id}>
            <button type="button" className={styles.navItem} aria-current={f.id === selectedId || undefined}
              data-sev={sevOf(f)} data-decision={f.decision} data-kind={f.kind} onClick={() => onSelect(f.id)}
              data-testid="studio-item" data-finding-id={f.id}>
              <span className={styles.navTop}>
                <span className={styles.navNo} data-content={f.kind === "missing" ? undefined : true}>{findingLabel(f, t)}</span>
                <span className={styles.sevTag} data-sev={sevOf(f)}>{t(`st.sev.${sevOf(f)}` as Key)}</span>
              </span>
              <span className={styles.navText} data-content>{preview(f, t)}</span>
              {(f.decision !== "open" || f.bookmarked) && (
                <span className={styles.navStatus}>
                  {f.bookmarked && <span aria-label={t("st.bookmarked")}>🔖 </span>}
                  {f.decision !== "open" && t(statusKey(f.decision))}
                </span>
              )}
            </button>
          </li>
        ))}
      </ol>
      {shown.length === 0 && (
        <p className="muted" data-testid="studio-none">
          {t("st.none")} {filtered && <button type="button" className={styles.link} onClick={() => setFilter(ALL)}>{t("st.resetFilters")}</button>}
        </p>
      )}
      {ctx.canEdit && open.length > 0 && <Bulk ctx={ctx} shown={shown} />}
      <p className={styles.keys}>{t("st.keys")}</p>
    </nav>
  );
}
