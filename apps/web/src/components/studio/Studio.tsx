"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import { ErrorLine } from "@/components/ErrorLine";
import { Loading, Skeleton } from "@/components/Skeleton";
import { api, errorText, type Finding, type Notebook, type ReviewDetail } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { toast } from "@/lib/toast";
import { ALL, byRisk, matches, step, type StudioFilter } from "@/lib/studio";
import { NavList } from "./NavList";
import { DocView, type View } from "./DocView";
import { Layout, useLayout } from "./Layout";
import { Inspector } from "./Inspector";
import { ActivityPanel, CommentsPanel, VersionsPanel } from "./Panels";
import { Overview, Toolbar } from "./Toolbar";
import { ShortcutsDialog } from "./ReviewBar";
import { Completion } from "./Completion";
import styles from "./Studio.module.css";

export type Patch = { decision?: Finding["decision"]; edited_text?: string; reject_reason?: string; note?: string; bookmarked?: boolean };
export type Ctx = {
  notebookId: string;
  review: ReviewDetail;
  canEdit: boolean;
  path: { notebook_id: string; review_id: string };
  decide: (f: Finding, patch: Patch, undoable?: boolean) => Promise<boolean>;
  /** #404: revert the finding's last decision on the server (logged; works after a reload) */
  undo: (f: Finding) => Promise<void>;
  setView: (v: View) => void;
  bulk: (ids: string[], decision: "accepted" | "dismissed" | "deferred") => Promise<void>;
  reload: () => Promise<void>;
  setReview: (r: ReviewDetail) => void;
  /** something changed on the server: panels reload versions, comments and activity */
  bump: () => void;
  /** requests in flight, for the "saving… / all changes saved" line */
  saving: number;
  track: <R>(p: Promise<R>) => Promise<R>;
  findings: Finding[];
  select: (id: string) => void;
  notebookTitle: string | null;
};

type Tab = "finding" | "versions" | "activity" | "comments";
type Pane = "list" | "doc" | "inspect";

const DECISION_STATUS: Record<Finding["decision"], Key> = {
  open: "fd.decOpen",
  accepted: "fd.decAccepted",
  dismissed: "fd.decDismissed",
  edited: "fd.decEdited",
  deferred: "fd.decDeferred",
  verify: "fd.decVerify",
};
export const statusKey = (d: Finding["decision"]) => DECISION_STATUS[d];
const PANE_LABEL: Record<Pane, Key> = { list: "st.mList", doc: "st.mDoc", inspect: "st.mInspect" };
const TAB_LABEL: Record<Tab, Key> = { finding: "st.tabFinding", versions: "st.tabVersions", comments: "st.tabComments", activity: "st.tabActivity" };

function TabRow<V extends string>({ className, labels, value, onChange, testid }: {
  className?: string; labels: Record<V, Key>; value: V; onChange: (v: V) => void; testid: string;
}) {
  const { t } = useT();
  return (
    <div className={className} role="tablist">
      {(Object.keys(labels) as V[]).map((v) => (
        <button key={v} type="button" role="tab" aria-selected={value === v} onClick={() => onChange(v)}
          data-testid={`${testid}-${v}`}>
          {t(labels[v])}
        </button>
      ))}
    </div>
  );
}

function RightPanel({ ctx, tab, setTab, selected, rev, original, findings, select }: {
  ctx: Ctx; tab: Tab; setTab: (t: Tab) => void; selected: Finding | null; rev: number; original: string;
  findings: Finding[]; select: (id: string) => void;
}) {
  const { t } = useT();
  const ref = useFitToViewport();
  const body: Record<Tab, () => React.ReactNode> = {
    finding: () => (
      <>
        <Completion ctx={ctx} />
        <Inspector ctx={ctx} f={selected} key={selected?.id ?? "none"} />
      </>
    ),
    versions: () => <VersionsPanel ctx={ctx} rev={rev} original={original} />,
    comments: () => <CommentsPanel ctx={ctx} rev={rev} findings={findings} onSelect={select} />,
    activity: () => <ActivityPanel ctx={ctx} rev={rev} findings={findings} />,
  };
  return (
    <aside className={styles.right} aria-label={t("st.inspector")} ref={ref}>
      <DrawerClose />
      <TabRow className={styles.tabs} labels={TAB_LABEL} value={tab} onChange={setTab} testid="studio-tab" />
      {body[tab]()}
    </aside>
  );
}

/**
 * #404: on a desktop the panel is sticky, but until the page scrolls to it its bottom (and the
 * decision bar pinned there) can sit below the screen. Its height follows the visible part.
 */
function useFitToViewport() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      if (getComputedStyle(el.parentElement!).position !== "sticky") { el.style.maxHeight = ""; return; }
      const top = Math.max(el.getBoundingClientRect().top, 72);
      el.style.maxHeight = `${Math.max(320, window.innerHeight - top - 16)}px`;
    };
    fit();
    window.addEventListener("scroll", fit, { passive: true });
    window.addEventListener("resize", fit);
    return () => { window.removeEventListener("scroll", fit); window.removeEventListener("resize", fit); };
  }, []);
  return ref;
}

/** On a tablet the right panel slides over the document; this closes it. */
function DrawerClose() {
  const { t } = useT();
  return (
    <button type="button" className={styles.drawerClose} data-drawer-close aria-label={t("st.closeDrawer")} title={t("st.closeDrawer")}>
      ✕
    </button>
  );
}

function MissingScreen({ notebookId }: { notebookId: string }) {
  const { t } = useT();
  return (
    <>
      <SiteHeader right={<UserMenu />} />
      <main id="main" className="wrap" style={{ paddingTop: 64, maxWidth: 560 }}>
        <h1>{t("st.title")}</h1>
        <p className="muted" data-testid="studio-missing">{t("st.notFound")}</p>
        <Link href={`/app/n/${notebookId}?tab=review`}>{t("st.back")}</Link>
      </main>
    </>
  );
}

function LoadingScreen() {
  const { t } = useT();
  return (
    <>
      <SiteHeader right={<UserMenu />} />
      <main id="main" className="wrap" style={{ paddingTop: 40 }}>
        <Loading label={t("st.loading")} style={{ display: "grid", gap: 14 }}>
          <Skeleton w="40%" h={28} />
          <Skeleton w="100%" h={90} />
          <Skeleton w="100%" h={320} />
        </Loading>
      </main>
    </>
  );
}

/**
 * The Contract Intelligence Studio (#348): navigation on the left, the contract in the middle,
 * the legal analysis of the selected clause on the right. Every number, status and version on
 * screen comes from the API; nothing here is simulated.
 */
export function Studio({ notebookId, reviewId }: { notebookId: string; reviewId: string }) {
  const { t } = useT();
  const path = useMemo(() => ({ notebook_id: notebookId, review_id: reviewId }), [notebookId, reviewId]);
  const { nb, review, setReview, missing, draft, loadDraft, load, rev, bump } = useReviewData(path, notebookId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<StudioFilter>(ALL);
  const [view, setView] = useState<View>("doc");
  const [saving, setSaving] = useState(0);
  const track = useCallback(<R,>(p: Promise<R>): Promise<R> => {
    setSaving((n) => n + 1);
    return p.finally(() => setSaving((n) => n - 1));
  }, []);
  const layout = useLayout();
  const [tab, setTab] = useState<Tab>("finding");
  const [pane, setPane] = useState<Pane>("doc");
  const [err, setErr] = useState<string | null>(null);
  const { decide, bulk, undo } = useDecisions(path, setReview, bump, loadDraft, setErr, track);
  const [help, setHelp] = useState(false);
  const select = useCallback((id: string) => {
    setSelectedId(id);
    setTab("finding");
    setPane("inspect");
    layout.openDrawer();
    const q = new URLSearchParams(window.location.search);
    q.set("finding", id);
    window.history.replaceState(null, "", `?${q}`);
  }, [layout]);
  // a deep link (?finding=<id>) from the dashboard opens that finding, on a phone in its own pane
  const linked = useRef(false);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("finding");
    if (!id || linked.current || !review) return;
    linked.current = true;
    select(id);
  }, [review, select]);

  const findings = useMemo(() => (review ? byRisk(review.findings) : []), [review]);
  const shown = useMemo(() => findings.filter((f) => matches(f, filter)), [findings, filter]);
  const selected = findings.find((f) => f.id === selectedId) ?? null;

  useReviewKeys(shown, selectedId, select, () => setHelp(true));

  if (missing) return <MissingScreen notebookId={notebookId} />;
  if (!review) return <LoadingScreen />;

  const reload = async () => { await Promise.all([load(), loadDraft()]); bump(); };
  const canEdit = nb?.role === "owner" || nb?.role === "editor";
  const ctx: Ctx = { notebookId, review, canEdit, path, decide, undo, setView, bulk, reload, setReview, bump, saving, track, findings, select, notebookTitle: titleOf(nb) };
  return (
    <>
      <SiteHeader right={<UserMenu extra={<Link href="/app/contracts" className="hide-sm">{t("st.contracts")}</Link>} />} />
      <main id="main" className={styles.studio} data-testid="studio" data-status={review.status}>
        <Toolbar ctx={ctx} view={view} setView={setView} draft={draft} rev={rev} />
        <Overview ctx={ctx} findings={findings} onPick={(severity) => setFilter({ ...ALL, severity })} />
        <ErrorLine text={err} />
        <TabRow className={styles.mobileTabs} labels={PANE_LABEL} value={pane} onChange={setPane} testid="studio-pane" />
        <Layout layout={layout} pane={pane}
          left={<NavList ctx={ctx} all={findings} shown={shown} filter={filter} setFilter={setFilter}
            selectedId={selectedId} onSelect={select} />}
          center={<DocView ctx={ctx} draft={draft} view={view} selectedId={selectedId} onSelect={select} />}
          right={<RightPanel ctx={ctx} tab={tab} setTab={setTab} selected={selected} rev={rev}
            original={draft?.original ?? ""} findings={findings} select={select} />} />
        <p className={`muted ${styles.disclaimer}`}>{t("rv.disclaimer")}</p>
        {help && <ShortcutsDialog onClose={() => setHelp(false)} />}
      </main>
    </>
  );
}

type Path = { notebook_id: string; review_id: string };

/** The review, its working draft and the notebook role; polls while the worker runs. */
function useReviewData(path: Path, notebookId: string) {
  const [nb, setNb] = useState<Notebook | null>(null);
  const [review, setReview] = useState<ReviewDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [draft, setDraft] = useState<{ original: string; draft: string } | null>(null);
  const [rev, setRev] = useState(0); // bumps after every change: panels reload versions and activity
  const bump = useCallback(() => setRev((n) => n + 1), []);
  const load = useCallback(async () => {
    const { data, response } = await api.GET("/v1/notebooks/{notebook_id}/reviews/{review_id}", { params: { path } });
    if (data) setReview(data);
    else if (response.status === 404) setMissing(true);
  }, [path]);
  const loadDraft = useCallback(async () => {
    const { data } = await api.GET("/v1/notebooks/{notebook_id}/reviews/{review_id}/draft", { params: { path } });
    if (data) setDraft(data);
  }, [path]);

  useEffect(() => {
    void load();
    void loadDraft();
    void api.GET("/v1/notebooks/{notebook_id}", { params: { path: { notebook_id: notebookId } } })
      .then(({ data }) => { if (data) setNb(data); });
  }, [load, loadDraft, notebookId]);

  // live stage and progress while the worker runs: real counters from the API, no fake bar
  const running = review?.status === "queued" || review?.status === "running";
  useEffect(() => {
    if (!running) return;
    const h = setTimeout(() => void load(), 1200);
    return () => clearTimeout(h);
  }, [running, review, load]);
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && review?.status === "done") void loadDraft();
    wasRunning.current = running;
  }, [running, review?.status, loadDraft]);

  return { nb, review, setReview, missing, draft, loadDraft, load, rev, bump };
}

/** Decisions with undo, and bulk decisions; every change reloads the draft and the panels. */
function useDecisions(
  path: Path, setReview: (r: ReviewDetail) => void, bump: () => void, loadDraft: () => Promise<void>,
  setErr: (e: string | null) => void, track: Ctx["track"],
) {
  const { t } = useT();
  const undo = useCallback(async (f: Finding): Promise<void> => {
    setErr(null);
    const { data, error, response } = await track(api.POST("/v1/notebooks/{notebook_id}/reviews/{review_id}/findings/{finding_id}/undo", {
      params: { path: { ...path, finding_id: f.id } },
    }));
    if (response.status === 409) { toast(t("rb.nothingToUndo")); return; }
    if (error || !data) { setErr(errorText(error)); return; }
    setReview(data);
    bump();
    void loadDraft();
    const now = data.findings.find((x) => x.id === f.id)?.decision ?? "open";
    toast(t("rb.undone", { status: t(statusKey(now)) }));
  }, [path, loadDraft, t, bump, setReview, setErr, track]);

  const decide = useCallback(async (f: Finding, patch: Patch, undoable = true): Promise<boolean> => {
    setErr(null);
    const { data, error } = await track(api.PATCH("/v1/notebooks/{notebook_id}/reviews/{review_id}/findings/{finding_id}", {
      params: { path: { ...path, finding_id: f.id } }, body: patch,
    }));
    if (error) { setErr(errorText(error)); return false; }
    setReview(data);
    bump();
    void loadDraft();
    if (undoable && patch.decision && patch.decision !== f.decision) {
      // #404: the toast's Undo goes to the server, like the bar's: stored and logged
      toast(t("st.decided", { status: t(statusKey(patch.decision)) }), { label: t("st.undo"), run: () => undo(f) });
    }
    return true;
  }, [path, loadDraft, t, bump, setReview, setErr, track, undo]);

  const bulk = useCallback(async (ids: string[], decision: "accepted" | "dismissed" | "deferred") => {
    setErr(null);
    const { data, error } = await track(api.POST("/v1/notebooks/{notebook_id}/reviews/{review_id}/findings/bulk", {
      params: { path }, body: { finding_ids: ids, decision },
    }));
    if (error) return setErr(errorText(error));
    setReview(data);
    bump();
    void loadDraft();
    toast(t("st.bulkDone", { n: ids.length }));
  }, [path, loadDraft, t, bump, setReview, setErr, track]);

  return { decide, bulk, undo };
}

const typing = (el: HTMLElement | null) => !!el?.closest("input, textarea, select, [contenteditable]");
const click = (testid: string) => {
  const b = document.querySelector<HTMLButtonElement>(`[data-testid="studio-inspector"] [data-testid="${testid}"]`);
  if (!b || b.disabled) return false;
  b.click();
  return true;
};
/** Single keys, no modifiers except Shift for the two decisions (#404): never while typing. */
const KEYS: Record<string, () => boolean> = {
  "/": () => { const s = document.querySelector<HTMLInputElement>('[data-testid="studio-search"]'); s?.focus(); return !!s; },
  o: () => click("bar-source") || click("studio-cite"),
  "shift+a": () => click("studio-accept"),
  "shift+r": () => click("studio-reject"),
  u: () => click("studio-undo"),
  escape: () => click("law-close"),
};

/** The action for a key press, or null: never with Ctrl / Cmd / Alt, while typing, or under a dialog. */
function keyOf(e: KeyboardEvent): string | null {
  if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target as HTMLElement | null)) return null;
  if (document.querySelector('[role="dialog"]')) return null;
  if (e.key === "?") return "?";
  const k = e.key.toLowerCase();
  return e.shiftKey && k.length === 1 && k !== "/" ? `shift+${k}` : k;
}

/** Keyboard review (#404): J / K walk the visible findings, the rest act on the open finding. */
function useReviewKeys(shown: Finding[], selectedId: string | null, select: (id: string) => void, help: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keyOf(e);
      if (k === null) return;
      if (k === "j" || k === "k") {
        const next = step(shown, selectedId, k === "j" ? 1 : -1);
        if (next) { e.preventDefault(); select(next.id); }
        return;
      }
      if (k === "?") { e.preventDefault(); help(); return; }
      if (KEYS[k]?.()) e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shown, selectedId, select, help]);
}

function titleOf(nb: { title: string } | null): string | null {
  return nb ? nb.title : null;
}
