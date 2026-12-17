"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crumbs } from "@/components/Crumbs";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import { ErrorLine } from "@/components/ErrorLine";
import { api, errorText } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { diffWords } from "@/lib/redline";
import { download } from "./Toolbar";
import styles from "./Compare.module.css";

type Result = components["schemas"]["CompareOut"];
type Row = components["schemas"]["CompareClause"];
type Option = { value: string; label: string };

/** Everything in the notebook that can be compared: documents, review drafts and their versions. */
function useOptions(notebookId: string): Option[] {
  const { t } = useT();
  const [opts, setOpts] = useState<Option[]>([]);
  useEffect(() => {
    const path = { notebook_id: notebookId };
    void (async () => {
      const [src, rev] = await Promise.all([
        api.GET("/v1/notebooks/{notebook_id}/sources", { params: { path } }),
        api.GET("/v1/notebooks/{notebook_id}/reviews", { params: { path } }),
      ]);
      const out: Option[] = (src.data?.items ?? []).filter((s) => s.status === "ready").map((s) => ({ value: `source:${s.id}`, label: s.title }));
      for (const r of (rev.data?.items ?? []).filter((x) => x.status === "done").slice(0, 6)) {
        const title = r.title ?? r.source_title;
        out.push({ value: `draft:${r.id}`, label: t("st.cmpDraft", { title }) });
        const v = await api.GET("/v1/notebooks/{notebook_id}/reviews/{review_id}/versions", { params: { path: { ...path, review_id: r.id } } });
        for (const x of v.data?.items ?? []) out.push({ value: `version:${r.id}:${x.n}`, label: t("st.cmpVersion", { title, n: x.n }) });
      }
      setOpts(out);
    })();
  }, [notebookId, t]);
  return opts;
}

function Picker({ id, label, value, options, onChange }: { id: string; label: string; value: string; options: Option[]; onChange: (v: string) => void }) {
  return (
    <label className={styles.pick}>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} data-testid={id}>
        <option value="">—</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

/**
 * Contract comparison: two documents (or a draft and a version) aligned clause by clause, with
 * what changed in amounts, dates, durations and obligations. Computed by the API, not a model.
 */
export function Compare({ notebookId }: { notebookId: string }) {
  const { t } = useT();
  const options = useOptions(notebookId);
  const [left, setLeft] = useState("");
  const [right, setRight] = useState("");
  const [only, setOnly] = useState(true);
  const [res, setRes] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setLeft(q.get("left") ?? "");
    setRight(q.get("right") ?? "");
  }, []);
  const run = useCallback(async () => {
    if (!left || !right) return;
    setErr(null);
    const { data, error } = await api.GET("/v1/notebooks/{notebook_id}/compare", {
      params: { path: { notebook_id: notebookId }, query: { left, right } },
    });
    if (error) { setRes(null); return setErr(errorText(error)); }
    setRes(data as Result);
    setAt(0);
    window.history.replaceState(null, "", `?left=${encodeURIComponent(left)}&right=${encodeURIComponent(right)}`);
  }, [left, right, notebookId]);
  useEffect(() => { void run(); }, [run]);
  const rows = useMemo(() => (res ? res.clauses.filter((r) => !only || r.status !== "same") : []), [res, only]);
  const changed = rows.filter((r) => r.status !== "same");
  const box = useRef<HTMLDivElement>(null);
  const go = (d: 1 | -1) => {
    if (!changed.length) return;
    const n = (at + d + changed.length) % changed.length;
    setAt(n);
    box.current?.querySelector(`[data-change="${n}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  const exportUrl = (format: "docx" | "pdf") => `/v1/notebooks/${notebookId}/compare?${new URLSearchParams({ left, right, format })}`;
  return (
    <>
      <SiteHeader right={<UserMenu extra={<Link href="/app/contracts" className="hide-sm">{t("st.contracts")}</Link>} />} />
      <main id="main" className={styles.page} data-testid="compare">
        <Crumbs testId="compare-crumbs" fallback={`/app/n/${notebookId}`} trail={[
          { href: "/app", label: t("crumb.home") }, { href: `/app/n/${notebookId}`, label: t("crumb.notebook") }, { label: t("st.cmpTitle") },
        ]} />
        <h1>{t("st.cmpTitle")}</h1>
        <div className={styles.pickers}>
          <Picker id="cmp-left" label={t("st.cmpLeft")} value={left} options={options} onChange={setLeft} />
          <span aria-hidden className={styles.arrow}>→</span>
          <Picker id="cmp-right" label={t("st.cmpRight")} value={right} options={options} onChange={setRight} />
        </div>
        <ErrorLine text={err} />
        {!res && !err && <p className="muted">{t("st.cmpPick")}</p>}
        {res && (
          <>
            <div className={styles.bar}>
              <p className={styles.summary} data-testid="cmp-summary">{t("st.cmpSummary", res.summary)}</p>
              <div className={styles.tools}>
                <label><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> {t("st.cmpOnlyChanges")}</label>
                <button type="button" className="btn btn-quiet" onClick={() => go(-1)} disabled={!changed.length}>{t("st.prev")}</button>
                <button type="button" className="btn btn-quiet" onClick={() => go(1)} disabled={!changed.length} data-testid="cmp-next">{t("st.next")}</button>
                <button type="button" className="btn btn-quiet" onClick={() => void download(exportUrl("pdf"), t("st.exportFailed"))} data-testid="cmp-export-pdf">{t("st.cmpExportPdf")}</button>
                <button type="button" className="btn" onClick={() => void download(exportUrl("docx"), t("st.exportFailed"))} data-testid="cmp-export">{t("st.cmpExport")}</button>
              </div>
            </div>
            {rows.length === 0 && <p className="muted" data-testid="cmp-none">{t("st.cmpNone")}</p>}
            <div ref={box} className={styles.rows}>
              <div className={styles.heads} aria-hidden><span>{labelOf(options, left) ?? res.left_title}</span><span>{labelOf(options, right) ?? res.right_title}</span></div>
              {rows.map((r, i) => <CompareRow key={i} r={r} index={r.status === "same" ? -1 : changed.indexOf(r)} current={changed.indexOf(r) === at} />)}
            </div>
            <p className="muted">{t("st.cmpNote")}</p>
          </>
        )}
      </main>
    </>
  );
}

function CompareRow({ r, index, current }: { r: Row; index: number; current: boolean }) {
  const { t } = useT();
  const sig = Boolean(r.significant) && r.status === "changed";
  return (
    <section className={styles.row} data-status={r.status} data-change={changeAttr(index)} aria-current={current || undefined}
      data-testid="cmp-row" data-significant={r.significant || undefined}>
      <header className={styles.rowHead}>
        <strong data-content>{r.right_path ?? r.left_path}</strong>
        <span className={styles.badge} data-status={r.status}>{t(`st.cmpStatus.${r.status}` as Key)}</span>
        {sig && <span className={styles.badge} data-status="significant">{t("st.cmpSignificant")}</span>}
      </header>
      <Pair r={r} />
      <Changes changes={r.changes ?? []} />
    </section>
  );
}

function changeAttr(index: number): number | undefined {
  return index >= 0 ? index : undefined;
}

function Side({ segs, drop, Mark, fallback }: {
  segs: ReturnType<typeof diffWords> | null; drop: "add" | "del"; Mark: "ins" | "del"; fallback: string | null | undefined;
}) {
  if (!segs) return <p className={styles.text} data-content>{fallback ?? "—"}</p>;
  return (
    <p className={styles.text} data-content>
      {segs.map((s, i) => (s.kind === drop ? null : s.kind === "same" ? <span key={i}>{s.text}</span> : <Mark key={i}>{s.text}</Mark>))}
    </p>
  );
}

function Pair({ r }: { r: Row }) {
  const segs = useMemo(() => (r.left && r.right ? diffWords(r.left, r.right) : null), [r.left, r.right]);
  return (
    <div className={styles.pair}>
      <Side segs={segs} drop="add" Mark="del" fallback={r.left} />
      <Side segs={segs} drop="del" Mark="ins" fallback={r.right} />
    </div>
  );
}

function Changes({ changes }: { changes: NonNullable<Row["changes"]> }) {
  const { t } = useT();
  if (changes.length === 0) return null;
  return (
    <ul className={styles.changes} data-testid="cmp-changes">
      {changes.map((c, i) => (
        <li key={i}><b>{t(`st.cmpKind.${c.kind}` as Key)}:</b> <span data-content>{c.before ?? "—"} → {c.after ?? "—"}</span></li>
      ))}
    </ul>
  );
}

function labelOf(options: { value: string; label: string }[], value: string): string | undefined {
  return options.find((o) => o.value === value)?.label;
}
