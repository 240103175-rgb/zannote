"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { API_URL, api, errorText, type Finding, type ReviewDetail } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { toast } from "@/lib/toast";
import { MoreMenu } from "@/components/MoreMenu";
import { Crumbs } from "@/components/Crumbs";
import { heat, overall, RISKS, type Severity } from "@/lib/studio";
import { Dialog } from "@/components/Dialog";
import type { Ctx } from "./Studio";
import { VIEWS, type View } from "./DocView";
import { formatDate } from "./LawPanel";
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

export type ExportFormat = "docx" | "report" | "csv" | "xlsx" | "pdf" | "report_pdf" | "original_pdf";

export function exportPath(ctx: Ctx, format: ExportFormat, version?: number, include?: string[]): string {
  const q = new URLSearchParams({ format });
  if (version) q.set("version", String(version));
  for (const part of include ?? []) q.append("include", part);
  return `/v1/notebooks/${ctx.notebookId}/reviews/${ctx.review.id}/export?${q}`;
}

const VIEW_LABEL: Record<View, Key> = {
  original: "st.viewOriginal", doc: "st.viewDoc", side: "st.viewSide", redline: "st.viewRedline",
  findings: "st.viewFindings", clean: "st.viewClean",
};
const PARTS = ["summary", "findings", "suggestions", "citations", "comments", "history"] as const;

/** The report with only the parts the user chose; the clean draft never carries any of them. */
function ExportDialog({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const { t } = useT();
  const [parts, setParts] = useState<string[]>([...PARTS]);
  const flip = (p: string) => setParts((xs) => (xs.includes(p) ? xs.filter((x) => x !== p) : [...xs, p]));
  return (
    <Dialog title={t("st.exportOptions")} onClose={onClose}>
      <fieldset className={styles.parts} data-testid="export-parts">
        <legend className="sr-only">{t("st.exportOptions")}</legend>
        {PARTS.map((p) => (
          <label key={p}><input type="checkbox" checked={parts.includes(p)} onChange={() => flip(p)} data-testid={`part-${p}`} /> {t(`st.part.${p}` as Key)}</label>
        ))}
      </fieldset>
      <p className={styles.small}>{t("st.cleanNote")}</p>
      <div className={styles.dialogBtns}>
        <button type="button" className="btn btn-quiet" disabled={parts.length === 0} data-testid="export-parts-pdf"
          onClick={() => { void download(exportPath(ctx, "report_pdf", undefined, parts), t("st.exportFailed")); onClose(); }}>
          {t("st.exportPdfGo")}
        </button>
        <button type="button" className="btn" disabled={parts.length === 0} data-testid="export-parts-docx"
          onClick={() => { void download(exportPath(ctx, "report", undefined, parts), t("st.exportFailed")); onClose(); }}>
          {t("st.exportGo")}
        </button>
      </div>
    </Dialog>
  );
}

function ExportMenu({ ctx }: { ctx: Ctx }) {
  const { t } = useT();
  const [options, setOptions] = useState(false);
  const get = (format: Parameters<typeof exportPath>[1]) => () => void download(exportPath(ctx, format), t("st.exportFailed"));
  const items = [
    { label: t("st.exportDocx"), testId: "export-docx", onSelect: get("docx") },
    { label: t("st.exportPdfDraft"), testId: "export-pdf-draft", onSelect: get("pdf") },
    { label: t("st.exportReport"), testId: "export-report", onSelect: get("report") },
    { label: t("st.exportPdfReport"), testId: "export-pdf-report", onSelect: get("report_pdf") },
    { label: t("st.exportPdfRisk"), testId: "export-pdf-risk",
      onSelect: () => void download(exportPath(ctx, "report_pdf", undefined, ["summary"]), t("st.exportFailed")) },
    { label: t("st.exportOptions"), testId: "export-options", onSelect: () => setOptions(true) },
    { label: t("st.exportXlsx"), testId: "export-xlsx", onSelect: get("xlsx") },
    { label: t("st.exportCsv"), testId: "export-csv", onSelect: get("csv") },
  ];
  if (ctx.review.has_file) {
    items.push({ label: t("st.exportOriginal"), testId: "export-original",
      onSelect: () => void download(`/v1/notebooks/${ctx.notebookId}/sources/${ctx.review.source_id}/file`, t("st.exportFailed")) });
  }
  items.push({ label: t("st.exportOriginalPdf"), testId: "export-original-pdf", onSelect: get("original_pdf") });
  return (
    <>
      <MoreMenu name={t("st.export")} testId="studio-export" trigger={<>{t("st.export")} ▾</>} items={items} />
      {options && <ExportDialog ctx={ctx} onClose={() => setOptions(false)} />}
    </>
  );
}

/** Rename in place: the review keeps the document's own title underneath. */
function Title({ ctx }: { ctx: Ctx }) {
  const { t } = useT();
  const r = ctx.review;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(r.title ?? r.source_title);
  async function save() {
    const { data, error } = await ctx.track(api.PATCH("/v1/notebooks/{notebook_id}/reviews/{review_id}", {
      params: { path: ctx.path }, body: { title: value.trim() === r.source_title ? "" : value.trim() },
    }));
    if (error) return toast(errorText(error));
    ctx.setReview(data);
    ctx.bump();
    setEditing(false);
  }
  if (editing) {
    return (
      <form className={styles.renameForm} onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={300} autoFocus aria-label={t("st.titleLabel")}
          data-testid="studio-rename-input" onKeyDown={(e) => { if (e.key === "Escape") setEditing(false); }} />
        <button type="submit" className="btn" disabled={!value.trim()} data-testid="studio-rename-save">{t("st.save")}</button>
      </form>
    );
  }
  return (
    <>
      <h1 className={styles.docTitle} data-content data-testid="studio-title">{r.title ?? r.source_title}</h1>
      {ctx.canEdit && (
        <button type="button" className={styles.iconBtn} onClick={() => setEditing(true)} aria-label={t("st.rename")} title={t("st.rename")}
          data-testid="studio-rename">✎</button>
      )}
    </>
  );
}

function Star({ ctx }: { ctx: Ctx }) {
  const { t } = useT();
  const on = ctx.review.favorite;
  async function flip() {
    const { data, error } = await ctx.track(api.PATCH("/v1/notebooks/{notebook_id}/reviews/{review_id}", {
      params: { path: ctx.path }, body: { favorite: !on },
    }));
    if (error) return toast(errorText(error));
    ctx.setReview(data);
  }
  if (!ctx.canEdit) return null;
  const label = t(on ? "st.unfavorite" : "st.favorite");
  return (
    <button type="button" className={styles.iconBtn} aria-pressed={on} onClick={() => void flip()} aria-label={label} title={label} data-testid="studio-star">
      {on ? "★" : "☆"}
    </button>
  );
}

/** "v3 · All changes saved": the latest version number and whether requests are in flight. */
function SaveState({ ctx, rev }: { ctx: Ctx; rev: number }) {
  const { t } = useT();
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    void api.GET("/v1/notebooks/{notebook_id}/reviews/{review_id}/versions", { params: { path: ctx.path } })
      .then(({ data }) => setN(data?.items.reduce((m, v) => Math.max(m, v.n), 0) || null));
  }, [ctx.path, rev]);
  return (
    <span className={styles.saveState} aria-live="polite" data-testid="studio-save-state" data-saving={ctx.saving > 0 || undefined}>
      {n !== null && <span data-testid="studio-version">{t("st.versionN", { n })} · </span>}
      {ctx.saving > 0 ? t("st.saving") : t("st.saved")}
    </span>
  );
}

/** Stop a running review, or run a finished one again with the same settings. */
function RunButtons({ ctx }: { ctx: Ctx }) {
  const { t } = useT();
  const router = useRouter();
  const r = ctx.review;
  const running = r.status === "queued" || r.status === "running";
  if (!ctx.canEdit) return null;
  async function cancel() {
    const { data, error } = await ctx.track(api.POST("/v1/notebooks/{notebook_id}/reviews/{review_id}/cancel", { params: { path: ctx.path } }));
    if (error) return toast(errorText(error));
    ctx.setReview({ ...r, ...data });
    toast(t("st.cancelled"));
  }
  async function again() {
    const { data, error } = await ctx.track(api.POST("/v1/notebooks/{notebook_id}/reviews/{review_id}/reanalyze", { params: { path: ctx.path } }));
    if (error) return toast(errorText(error));
    toast(t("st.reanalyzed"));
    router.push(`/app/n/${ctx.notebookId}/review/${data.id}`);
  }
  if (running) {
    return <button type="button" className="btn btn-quiet" onClick={() => void cancel()} data-testid="studio-cancel">{t("st.cancelRun")}</button>;
  }
  return <button type="button" className="btn btn-quiet" onClick={() => void again()} data-testid="studio-reanalyze">{t("st.reanalyze")}</button>;
}

export function Toolbar({ ctx, view, setView, draft, rev }: {
  ctx: Ctx; view: View; setView: (v: View) => void; draft: { original: string; draft: string } | null; rev: number;
}) {
  const { t } = useT();
  const r = ctx.review;
  const done = r.status === "done";
  const edited = draft !== null && draft.draft !== draft.original;
  return (
    <div className={styles.toolbar} data-print="hide">
      <div className={styles.titleRow}>
        <Crumbs testId="studio-crumbs" fallback={`/app/n/${ctx.notebookId}?tab=review&review=${r.id}`} trail={[
          { href: "/app", label: t("crumb.home") },
          { href: `/app/n/${ctx.notebookId}?tab=review`, label: ctx.notebookTitle ?? t("crumb.notebook") },
          { label: t("st.title") },
        ]} />
        <Title ctx={ctx} />
        <Star ctx={ctx} />
        <div className={styles.badges}>
          <TypeBadge ctx={ctx} />
          <span className={styles.badge} data-testid="studio-mode">
            {t(`st.mode.${r.mode}` as Key)}{r.perspective !== "neutral" && <> · {t(`st.persp.${r.perspective}` as Key)}</>}
          </span>
        </div>
      </div>
      <div className={styles.toolRow}>
        {done && (
          <div className={styles.segmented} role="radiogroup" aria-label={t("st.viewsLabel")}>
            {VIEWS.map((v) => (
              <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
                data-testid={`studio-view-${v}`}>
                {t(VIEW_LABEL[v])}
                {(v === "redline" || v === "side") && edited && <span className={styles.dot} aria-hidden />}
              </button>
            ))}
          </div>
        )}
        <div className={styles.toolEnd}>
          <SaveState ctx={ctx} rev={rev} />
          <RunButtons ctx={ctx} />
          {done && (
            <Link className="btn btn-quiet" data-testid="studio-compare"
              href={`/app/n/${ctx.notebookId}/compare?left=source:${r.source_id}&right=draft:${r.id}`}>{t("st.compare")}</Link>
          )}
          {done && <ExportMenu ctx={ctx} />}
        </div>
      </div>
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
export function Overview({ ctx, findings, onPick }: {
  ctx: Ctx; findings: Finding[]; onPick: (s: "risks" | Severity) => void;
}) {
  const { t } = useT();
  const review = ctx.review;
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
    const key = review.error === "cancelled" ? "st.stage.cancelled" : "st.stage.failed";
    return <section className={styles.overview} data-testid="studio-failed"><h2 className={styles.failed}>{t(key)}</h2></section>;
  }
  // #364: every number here is the server's `stats`, the same object every other screen reads
  const st = review.stats;
  const sev = st.by_severity as Record<Severity, number>;
  const tiles: { key: Key; n: number; pick?: "risks" | Severity; tone?: string; id: string }[] = [
    { key: "st.ovIssues", n: st.issues, pick: "risks", tone: "risk", id: "issues" },
    { key: "st.ovCritical", n: st.critical, pick: "critical", tone: "critical", id: "critical" },
    { key: "rs.ovConflict", n: st.clauses_conflict, id: "conflict" },
    { key: "st.ovMissing", n: st.missing, id: "missing" },
    { key: "st.ovCompliant", n: st.clauses_compliant, pick: "none", tone: "ok", id: "compliant" },
    { key: "st.ovNoNorm", n: st.clauses_not_covered, pick: "info", id: "nonorm" },
    { key: "st.ovUnchecked", n: st.clauses_unchecked, pick: "verify", id: "unchecked" },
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
          {st.issues > 0 && RISKS.map((s) => sev[s] > 0 && <span key={s} data-sev={s} style={{ flexGrow: sev[s] }} />)}
        </div>
        <span className={styles.decided} data-testid="studio-decided">{t("st.ovDecided", { done: st.issues_decided, total: st.issues })}</span>
      </div>
      <p className={styles.small} data-testid="studio-legend">
        {t("rs.legend", { clauses: st.clauses, checked: st.clauses_checked, findings: st.findings })}
      </p>
      <Facts review={review} findings={findings} />
      <Heatmap ctx={ctx} findings={findings} />
    </section>
  );
}

const LANG: Record<string, Key> = { ru: "st.lang.ru", kk: "st.lang.kk", mixed: "st.lang.mixed" };

/** Facts about the document and the review, each from the stored review, with the rule shown. */
function Facts({ review, findings }: { review: ReviewDetail; findings: Finding[] }) {
  const { t } = useT();
  const st = review.stats;
  const dec = st.by_decision;
  const level = overall(findings);
  return (
    <dl className={styles.facts} data-testid="studio-facts">
      <div><dt>{t("st.ovOverall")}</dt><dd data-level={level} data-testid="studio-overall">{t(`st.overall.${level}` as Key)}</dd></div>
      <div><dt>{t("st.ovJurisdiction")}</dt><dd>{t("st.kz")}</dd></div>
      {review.language && <div><dt>{t("st.ovLanguage")}</dt><dd>{t(LANG[review.language]!)}</dd></div>}
      <ContractDates review={review} />
      <div><dt>{t("st.ovClauses")}</dt><dd data-testid="studio-clauses">{st.clauses}{review.truncated ? "+" : ""}</dd></div>
      <div><dt>{t("st.ovAccepted")}</dt><dd>{(dec.accepted ?? 0) + (dec.edited ?? 0)}</dd></div>
      <div><dt>{t("st.ovRejected")}</dt><dd>{dec.dismissed ?? 0}</dd></div>
      <div><dt>{t("st.ovUnresolved")}</dt><dd data-testid="studio-unresolved">{st.issues_open}</dd></div>
      <p className={styles.small}>{t("st.overallRule")} {review.type_set_by_user ? t("st.typeByUserRule") : t("st.typeRule")}</p>
    </dl>
  );
}

/** #398: the dates the contract states about itself; nothing is shown for a date it lacks. */
function ContractDates({ review }: { review: ReviewDetail }) {
  const { t, tag } = useT();
  if (!review.signed_on && !review.starts_on) return null;
  return (
    <>
      {review.signed_on && <div><dt>{t("st.ovSigned")}</dt><dd data-testid="studio-signed-on">{formatDate(review.signed_on, tag)}</dd></div>}
      {review.starts_on && <div><dt>{t("st.ovStarts")}</dt><dd data-testid="studio-starts-on">{formatDate(review.starts_on, tag)}</dd></div>}
    </>
  );
}

/** One cell per section, coloured by its worst finding, with the words on it too. */
function Heatmap({ ctx, findings }: { ctx: Ctx; findings: Finding[] }) {
  const { t } = useT();
  const cells = heat(findings);
  if (cells.length < 2) return null;
  return (
    <div className={styles.heatWrap}>
      <h3 className={styles.heatHead}>{t("st.heat")}</h3>
      <ol className={styles.heat} data-testid="studio-heat">
        {cells.map((c) => {
          const label = t("st.heatCell", { section: c.section, sev: t(`st.sev.${c.sev}` as Key), n: c.risks });
          return (
            <li key={c.section}>
              <button type="button" className={styles.heatCell} data-sev={c.sev} onClick={() => ctx.select(c.firstId)}
                aria-label={label} title={label} data-testid="heat-cell">
                <span data-content>{c.section}</span>
                <small>{t(`st.sev.${c.sev}` as Key)}{c.risks > 0 ? ` · ${c.risks}` : ""}</small>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
