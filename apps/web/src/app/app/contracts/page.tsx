"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Crumbs } from "@/components/Crumbs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import { Loading, Skeleton } from "@/components/Skeleton";
import { MoreMenu } from "@/components/MoreMenu";
import { Dialog } from "@/components/Dialog";
import { Analytics } from "@/components/studio/Analytics";
import { api, errorText, type Review } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { toast } from "@/lib/toast";
import { contractRisk, sortReviews, type ReviewSort } from "@/lib/contracts";
import styles from "./contracts.module.css";

const VIEWS = ["active", "favorites", "archived", "trash"] as const;
type View = (typeof VIEWS)[number];
const TYPES = ["employment", "service", "lease", "purchase", "supply", "loan", "nda", "partnership", "contractor", "other"] as const;
const SORTS: ReviewSort[] = ["date", "name", "risk", "progress"];

function Risks({ r }: { r: Review }) {
  const { t } = useT();
  if (r.status !== "done") {
    const key = r.status === "failed" ? (r.error === "cancelled" ? "st.stage.cancelled" : "st.stage.failed") : "st.stage.queued";
    return <>{t(key)}</>;
  }
  const { risks, critical } = contractRisk(r);
  return (
    <span className={styles.risk} data-zero={risks === 0 || undefined}>
      {risks}{critical > 0 && <> · {t("st.sev.critical")}: {critical}</>}
    </span>
  );
}

type Act = (r: Review, action: "rename" | "favorite" | "archive" | "delete" | "restore" | "reanalyze") => void;

function RowMenu({ r, view, act }: { r: Review; view: View; act: Act }) {
  const { t } = useT();
  const router = useRouter();
  const items = view === "trash"
    ? [{ label: t("st.restore"), testId: "row-restore", onSelect: () => act(r, "restore") }]
    : [
        { label: t("st.continue"), testId: "row-open", onSelect: () => router.push(`/app/n/${r.notebook_id}/review/${r.id}`) },
        { label: t("st.rename"), testId: "row-rename", onSelect: () => act(r, "rename") },
        { label: t(r.favorite ? "st.unfavorite" : "st.favorite"), testId: "row-star", onSelect: () => act(r, "favorite") },
        { label: t(r.archived ? "st.unarchive" : "st.archive"), testId: "row-archive", onSelect: () => act(r, "archive") },
        { label: t("st.reanalyze"), testId: "row-reanalyze", onSelect: () => act(r, "reanalyze") },
        { label: t("st.delete"), testId: "row-delete", onSelect: () => act(r, "delete"), danger: true },
      ];
  return <MoreMenu name={t("st.actions")} testId="row-menu" items={items} />;
}

function Row({ r, tag, view, act }: { r: Review; tag: string; view: View; act: Act }) {
  const { t } = useT();
  const dec = r.by_decision ?? {};
  const all = Object.values(dec).reduce((a, b) => a + b, 0);
  return (
    <tr data-testid="contract-row" data-id={r.id}>
      <td>
        {r.favorite && <span aria-label={t("st.favorite")} className={styles.star}>★ </span>}
        <Link href={`/app/n/${r.notebook_id}/review/${r.id}`} data-content>{r.title ?? r.source_title}</Link>
        {r.title && <div className="muted" data-content>{r.source_title}</div>}
      </td>
      <td data-content>{r.notebook_title}</td>
      <td>{t(`st.type.${r.contract_type ?? "other"}` as Key)}</td>
      <td><Risks r={r} /></td>
      <td>{all ? `${all - (dec.open ?? 0)} / ${all}` : "—"}</td>
      <td>{new Date(r.created_at).toLocaleDateString(tag)}</td>
      <td>{r.finished_at ? new Date(r.finished_at).toLocaleDateString(tag) : "—"}</td>
      <td><RowMenu r={r} view={view} act={act} /></td>
    </tr>
  );
}

function useReviews(view: View, q: string, type: string) {
  const [items, setItems] = useState<Review[] | null>(null);
  const load = useCallback(async () => {
    const query = { limit: 100, view, ...(q.trim() ? { q: q.trim() } : {}), ...(type ? { contract_type: type } : {}) };
    const { data } = await api.GET("/v1/reviews", { params: { query } });
    setItems(data?.items ?? []);
  }, [view, q, type]);
  useEffect(() => {
    const h = setTimeout(() => void load(), 200);
    return () => clearTimeout(h);
  }, [load]);
  return { items, load };
}

function useActions(load: () => Promise<void>, setRenaming: (r: Review) => void) {
  const { t } = useT();
  const router = useRouter();
  return useCallback<Act>((r, action) => {
    const path = { notebook_id: r.notebook_id!, review_id: r.id };
    const done = async (p: Promise<{ error?: unknown }>, msg: Key) => {
      const { error } = await p;
      if (error) return toast(errorText(error));
      toast(t(msg));
      await load();
    };
    const patch = (body: { favorite?: boolean; archived?: boolean }) => api.PATCH("/v1/notebooks/{notebook_id}/reviews/{review_id}", { params: { path }, body });
    const run: Record<string, () => void> = {
      rename: () => setRenaming(r),
      favorite: () => void done(patch({ favorite: !r.favorite }), "st.updated"),
      archive: () => void done(patch({ archived: !r.archived }), r.archived ? "st.unarchived" : "st.archived"),
      delete: () => void done(api.DELETE("/v1/notebooks/{notebook_id}/reviews/{review_id}", { params: { path } }), "st.deleted"),
      restore: () => void done(api.POST("/v1/notebooks/{notebook_id}/reviews/{review_id}/restore", { params: { path } }), "st.restored"),
      reanalyze: () => void api.POST("/v1/notebooks/{notebook_id}/reviews/{review_id}/reanalyze", { params: { path } }).then(({ data, error }) => {
        if (error) return toast(errorText(error));
        router.push(`/app/n/${r.notebook_id}/review/${data.id}`);
      }),
    };
    run[action]!();
  }, [load, router, setRenaming, t]);
}

function RenameDialog({ r, onClose, onDone }: { r: Review; onClose: () => void; onDone: () => Promise<void> }) {
  const { t } = useT();
  const [value, setValue] = useState(r.title ?? r.source_title);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await api.PATCH("/v1/notebooks/{notebook_id}/reviews/{review_id}", {
      params: { path: { notebook_id: r.notebook_id!, review_id: r.id } }, body: { title: value.trim() === r.source_title ? "" : value.trim() },
    });
    if (error) return toast(errorText(error));
    onClose();
    await onDone();
  }
  return (
    <Dialog title={t("st.rename")} onClose={onClose}>
      <form onSubmit={save} className={styles.renameForm}>
        <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={300} autoFocus aria-label={t("st.titleLabel")} data-testid="rename-input" />
        <button type="submit" className="btn" disabled={!value.trim()} data-testid="rename-save">{t("st.save")}</button>
      </form>
    </Dialog>
  );
}

function Filters({ view, setView, q, setQ, type, setType, sort, setSort }: {
  view: View; setView: (v: View) => void; q: string; setQ: (q: string) => void; type: string; setType: (t: string) => void;
  sort: ReviewSort; setSort: (s: ReviewSort) => void;
}) {
  const { t } = useT();
  return (
    <div className={styles.filters}>
      <div className={styles.tabs} role="tablist">
        {VIEWS.map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} data-testid={`view-${v}`}>
            {t(`st.view.${v}` as Key)}
          </button>
        ))}
      </div>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("st.searchContracts")}
        aria-label={t("st.searchContracts")} data-testid="contracts-search" />
      <select value={type} onChange={(e) => setType(e.target.value)} aria-label={t("st.typeLabel")} data-testid="contracts-type">
        <option value="">{t("st.allTypes")}</option>
        {TYPES.map((x) => <option key={x} value={x}>{t(`st.type.${x}` as Key)}</option>)}
      </select>
      <select value={sort} onChange={(e) => setSort(e.target.value as ReviewSort)} aria-label={t("st.sortLabel")} data-testid="contracts-sort">
        {SORTS.map((s) => <option key={s} value={s}>{t(`st.sort.${s}` as Key)}</option>)}
      </select>
    </div>
  );
}

const SORT_KEYS: readonly ReviewSort[] = ["date", "name", "risk", "progress"];

/** Tab, search, type and sort live in the URL, so «←» from a contract brings them back. */
function useUrlFilters() {
  const [f, setF] = useState({ view: "active" as View, q: "", type: "", sort: "date" as ReviewSort });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const view = (VIEWS as readonly string[]).includes(p.get("view") ?? "") ? (p.get("view") as View) : "active";
    const sort = SORT_KEYS.includes(p.get("sort") as ReviewSort) ? (p.get("sort") as ReviewSort) : "date";
    setF({ view, q: p.get("q") ?? "", type: p.get("type") ?? "", sort });
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const p = new URLSearchParams();
    if (f.view !== "active") p.set("view", f.view);
    if (f.q) p.set("q", f.q);
    if (f.type) p.set("type", f.type);
    if (f.sort !== "date") p.set("sort", f.sort);
    const qs = p.toString();
    window.history.replaceState(window.history.state, "", qs ? `?${qs}` : window.location.pathname);
  }, [f, ready]);
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  return { ...f, setView: set("view"), setQ: set("q"), setType: set("type"), setSort: set("sort") };
}

/** Contracts dashboard (#348, #354): every review across the user's notebooks, with real counters. */
export default function ContractsPage() {
  const { t, tag } = useT();
  const { view, setView, q, setQ, type, setType, sort, setSort } = useUrlFilters();
  const [renaming, setRenaming] = useState<Review | null>(null);
  const { items, load } = useReviews(view, q, type);
  const act = useActions(load, setRenaming);
  const rows = useMemo(() => (items ? sortReviews(items, sort) : null), [items, sort]);
  return (
    <>
      <SiteHeader right={<UserMenu extra={<Link href="/app" className="hide-sm">{t("ws.all")}</Link>} />} />
      <main id="main" className={`wrap ${styles.page}`}>
        <Crumbs testId="contracts-crumbs" fallback="/app" trail={[{ href: "/app", label: t("crumb.home") }, { label: t("st.contracts") }]} />
        <div className={styles.head}>
          <div>
            <h1>{t("st.contracts")}</h1>
            <p className="muted">{t("st.contractsLead")}</p>
          </div>
          <Link href="/app" className="btn" data-testid="contracts-upload">{t("st.uploadContract")}</Link>
        </div>
        <Filters view={view} setView={setView} q={q} setQ={setQ} type={type} setType={setType} sort={sort} setSort={setSort} />
        {view === "trash" && <p className="muted">{t("st.trashNote")}</p>}
        {rows === null ? (
          <Loading label={t("st.loading")} style={{ display: "grid", gap: 10 }}>
            {[0, 1, 2].map((i) => <Skeleton key={i} w="100%" h={48} />)}
          </Loading>
        ) : rows.length === 0 ? (
          <p className={styles.empty} data-testid="contracts-empty">{view === "active" && !q && !type ? t("st.contractsEmpty") : t("st.none")}</p>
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
                  <th>{t("st.colAnalyzed")}</th>
                  <th><span className="sr-only">{t("st.actions")}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => <Row key={r.id} r={r} tag={tag} view={view} act={act} />)}
              </tbody>
            </table>
          </div>
        )}
        {renaming && <RenameDialog r={renaming} onClose={() => setRenaming(null)} onDone={load} />}
        <Analytics />
      </main>
    </>
  );
}
