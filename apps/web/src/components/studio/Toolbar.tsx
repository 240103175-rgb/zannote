"use client";

import { useState } from "react";
import Link from "next/link";
import { API_URL, api, errorText, type Finding, type ReviewDetail } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { toast } from "@/lib/toast";
import { MoreMenu } from "@/components/MoreMenu";
import { progress, RISKS, severityCounts, type Severity } from "@/lib/studio";
import type { Ctx } from "./Studio";
import type { View } from "./DocView";
import styles from "./Studio.module.css";

const TYPES = ["employment", "service", "lease", "purchase", "supply", "loan", "nda", "partnership", "contractor", "other"] as const;
type ContractType = (typeof TYPES)[number];

/** Download a file the API builds (the session cookie goes with the request). */
export async function download(path: string, failed: string): Promise<void> {
  try {
    const res = await fetch(`${API_URL}${path}`, { credentials: "include" });
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    const cd = res.headers.get("content-disposition") ?? "";
    const name = decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(cd)?.[1] ?? "zannote");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch {
    toast(failed);
  }
}

export function exportPath(ctx: Ctx, format: "docx" | "report" | "csv", version?: number): string {
  const q = new URLSearchParams({ format });
  if (version) q.set("version", String(version));
  return `/v1/notebooks/${ctx.notebookId}/reviews/${ctx.review.id}/export?${q}`;
}

export function Toolbar({ ctx, view, setView, draft }: {
  ctx: Ctx; view: View; setView: (v: View) => void; draft: { original: string; draft: string } | null;
}) {
  const { t } = useT();
  const r = ctx.review;
  const done = r.status === "done";
  const edited = draft !== null && draft.draft !== draft.original;
  return (
    <div className={styles.toolbar} data-print="hide">
      <div className={styles.titleRow}>
        <Link href={`/app/n/${ctx.notebookId}?tab=review&review=${r.id}`} className={styles.crumb}>{t("st.back")}</Link>
        <h1 className={styles.docTitle} data-content data-testid="studio-title">{r.source_title}</h1>
        <div className={styles.badges}>
          <TypeBadge ctx={ctx} />
          <span className={styles.badge} data-testid="studio-mode">
            {t(`st.mode.${r.mode}` as Key)}{r.perspective !== "neutral" && <> · {t(`st.persp.${r.perspective}` as Key)}</>}
          </span>
        </div>
      </div>
      {done && (
        <div className={styles.toolRow}>
          <div className={styles.segmented} role="radiogroup" aria-label={t("st.viewsLabel")}>
            {(["doc", "redline", "clean"] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
                data-testid={`studio-view-${v}`}>
                {t(v === "doc" ? "st.viewDoc" : v === "redline" ? "st.viewRedline" : "st.viewClean")}
                {v === "redline" && edited && <span className={styles.dot} aria-hidden />}
              </button>
            ))}
          </div>
          <MoreMenu name={t("st.export")} testId="studio-export" trigger={<>{t("st.export")} ▾</>}
            items={[
              { label: t("st.exportDocx"), testId: "export-docx", onSelect: () => void download(exportPath(ctx, "docx"), t("st.exportFailed")) },
              { label: t("st.exportReport"), testId: "export-report", onSelect: () => void download(exportPath(ctx, "report"), t("st.exportFailed")) },
              { label: t("st.exportCsv"), testId: "export-csv", onSelect: () => void download(exportPath(ctx, "csv"), t("st.exportFailed")) },
              { label: t("st.print"), testId: "export-print", onSelect: () => window.print() },
            ]} />
        </div>
      )}
    </div>
  );
}

function TypeBadge({ ctx }: { ctx: Ctx }) {
  const { t } = useT();
  const r = ctx.review;
  const [busy, setBusy] = useState(false);
  const type = (r.contract_type ?? "other") as ContractType;
  async function change(v: ContractType) {
    setBusy(true);
    const { data, error } = await api.PATCH("/v1/notebooks/{notebook_id}/reviews/{review_id}", {
      params: { path: ctx.path }, body: { contract_type: v },
    });
    setBusy(false);
    if (error) return toast(errorText(error));
    ctx.setReview(data);
    toast(t("st.typeSaved"));
  }
  const low = r.type_confidence === "low" && !r.type_set_by_user;
  return (
    <label className={styles.badge} data-low={low || undefined} title={low ? t("st.typeLow") : undefined}>
      <span className="sr-only">{t("st.typeLabel")}</span>
      {low && <span aria-hidden>⚠ </span>}
      {ctx.canEdit ? (
        <select value={type} onChange={(e) => void change(e.target.value as ContractType)} disabled={busy}
          data-testid="studio-type" aria-describedby={low ? "type-low" : undefined}>
          {TYPES.map((x) => <option key={x} value={x}>{t(`st.type.${x}` as Key)}</option>)}
        </select>
      ) : t(`st.type.${type}` as Key)}
      {low && <span id="type-low" className="sr-only">{t("st.typeLow")}</span>}
    </label>
  );
}

const STAGES = ["queued", "retrieving", "analyzing", "missing"] as const;

/** Real counters from the API; while the worker runs, the real pipeline stage. */
export function Overview({ review, findings, onPick }: {
  review: ReviewDetail; findings: Finding[]; onPick: (s: "risks" | Severity) => void;
}) {
  const { t } = useT();
  if (review.status === "queued" || review.status === "running") {
    const stage = (STAGES as readonly string[]).includes(review.stage) ? review.stage : "queued";
    const total = review.clause_total;
    return (
      <section className={styles.overview} aria-live="polite" data-testid="studio-progress">
        <ol className={styles.stages}>
          {STAGES.map((s, i) => (
            <li key={s} data-state={s === stage ? "now" : STAGES.indexOf(stage as (typeof STAGES)[number]) > i ? "done" : "next"}>
              {t(`st.stage.${s}` as Key, { done: review.clause_done, total })}
            </li>
          ))}
        </ol>
        {stage === "analyzing" && total > 0 ? (
          <div className={styles.bar} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={review.clause_done}
            aria-label={t("rv.checkedBar")}>
            <span style={{ width: `${Math.max(3, (100 * review.clause_done) / total)}%` }} />
          </div>
        ) : <span className="indeterminate" role="progressbar" aria-label={t(`st.stage.${stage}` as Key, { done: 0, total })} />}
      </section>
    );
  }
  if (review.status === "failed") {
    return <section className={styles.overview}><h2 className={styles.failed}>{t("st.stage.failed")}</h2></section>;
  }
  const sev = severityCounts(findings);
  const issues = RISKS.reduce((n, s) => n + sev[s], 0);
  const { decided, total } = progress(findings);
  const tiles: { key: Key; n: number; pick?: "risks" | Severity; tone?: string; id: string }[] = [
    { key: "st.ovIssues", n: issues, pick: "risks", tone: "risk", id: "issues" },
    { key: "st.ovCritical", n: sev.critical, pick: "critical", tone: "critical", id: "critical" },
    { key: "st.ovMissing", n: review.missing, id: "missing" },
    { key: "st.ovCompliant", n: review.compliant, pick: "none", tone: "ok", id: "compliant" },
    { key: "st.ovNoNorm", n: review.not_covered, pick: "info", id: "nonorm" },
    { key: "st.ovUnchecked", n: review.unchecked, pick: "verify", id: "unchecked" },
  ];
  return (
    <section className={styles.overview} data-testid="studio-overview" data-print="hide">
      <div className={styles.tiles}>
        {tiles.map((x) => (
          <button key={x.id} type="button" className={styles.tile} data-tone={x.tone} disabled={!x.pick || x.n === 0}
            onClick={() => x.pick && onPick(x.pick)} data-testid={`ov-${x.id}`}>
            <span className={styles.tileN}>{x.n}</span>
            <span className={styles.tileL}>{t(x.key)}</span>
          </button>
        ))}
      </div>
      <div className={styles.riskRow}>
        <div className={styles.riskBar} role="img" aria-label={`${t("st.ovRisk")}: ${RISKS.map((s) => `${t(`st.sev.${s}` as Key)} ${sev[s]}`).join(", ")}`}>
          {issues > 0 && RISKS.map((s) => sev[s] > 0 && <span key={s} data-sev={s} style={{ flexGrow: sev[s] }} />)}
        </div>
        <span className={styles.decided} data-testid="studio-decided">{t("st.ovDecided", { done: decided, total })}</span>
      </div>
    </section>
  );
}
