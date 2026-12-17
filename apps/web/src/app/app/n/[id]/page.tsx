"use client";

import { use, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Crumbs } from "@/components/Crumbs";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SourcesPanel } from "@/components/SourcesPanel";
import { AnswerView, PendingAnswer } from "@/components/AnswerView";
import { STACKED, SourceViewer, type Selected } from "@/components/SourceViewer";
import { AskBox, type Seed } from "@/components/AskBox";
import { GettingStarted } from "@/components/GettingStarted";
import { Loading, Skeleton, SkeletonText } from "@/components/Skeleton";
import { ReviewPanel } from "@/components/ReviewPanel";
import { ShareDialog } from "@/components/ShareDialog";
import { Dialog } from "@/components/Dialog";
import { MoreMenu } from "@/components/MoreMenu";
import { UserMenu } from "@/components/UserMenu";
import ui from "@/components/ui.module.css";
import { api, errorText, type Answer, type Notebook, type Source } from "@/lib/api/client";
import { shortTitle } from "@/lib/text";
import { useT } from "@/lib/i18n/client";
import type { T, TN } from "@/lib/i18n/core";
import { copyText, toast } from "@/lib/toast";
import { handOffUndo } from "@/lib/undo";
import styles from "./workspace.module.css";

export default function Workspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useT();
  const [nb, setNb] = useState<Notebook | null>(null);
  const { sources, sourcesLoaded, loadSources } = useSources(id);
  const [answers, setAnswers] = useState<Answer[] | null>(null);
  const [hasMore, setHasMore] = useState(false); // older answers exist beyond the loaded page (#367)
  const [pending, setPending] = useState<string | null>(null);
  const [seed, setSeed] = useState<Seed | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [tab, setTab] = useState<Tab>("ask");
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [prefer, setPrefer] = useState<{ id: string; n: number } | null>(null);

  // deep link: /app/n/<id>?tab=review&review=<review id>
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("tab") === "review") setTab("review");
    setReviewId(q.get("review"));
  }, []);

  const switchTab = useCallback((t: Tab, review: string | null = null) => {
    setTab(t);
    setSelected(null);
    const q = new URLSearchParams();
    if (t === "review") q.set("tab", "review");
    if (review) q.set("review", review);
    window.history.replaceState(null, "", q.size ? `?${q}` : window.location.pathname);
  }, []);

  useEffect(() => {
    api.GET("/v1/notebooks/{notebook_id}", { params: { path: { notebook_id: id } } }).then(({ data, response }) => {
      if (response.status === 401) {
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
        return;
      }
      if (response.status === 404) setMissing(true);
      setNb(data ?? null);
    });
    api.GET("/v1/notebooks/{notebook_id}/answers", { params: { path: { notebook_id: id }, query: { limit: PAGE } } })
      .then(({ data }) => { setAnswers((data?.items ?? []).reverse()); setHasMore(data?.has_more ?? false); })
      .catch(() => setAnswers([]));
  }, [id]);

  // #367: the page before the oldest loaded answer goes on top of the thread
  const loadEarlier = useCallback(async () => {
    const oldest = answers?.[0];
    if (!oldest) return;
    const { data, error } = await api.GET("/v1/notebooks/{notebook_id}/answers", {
      params: { path: { notebook_id: id }, query: { limit: PAGE, before: oldest.id } },
    });
    if (error || !data) { toast(t("ws.earlierFailed")); return; }
    setAnswers((a) => [...data.items.reverse(), ...(a ?? [])]);
    setHasMore(data.has_more);
  }, [answers, id, t]);

  const onAsk = useCallback((q: string) => setPending(q), []);
  const onFail = useCallback(() => setPending(null), []);
  const onAnswer = useCallback((data: Answer) => {
    setPending(null);
    setAnswers((a) => [...(a ?? []), data]);
    // wide screens: open the first cited norm next to the answer. In the stacked layout the
    // viewer is below everything, so jumping there would hide the answer the user is waiting for.
    const first = data.sentences[0];
    const c = first?.citations[0];
    if (first && c && !window.matchMedia(STACKED).matches) setSelected({ citation: c, claim: first.text });
  }, []);

  const canEdit = canEditRole(nb);
  const ready = sourcesLoaded && nb !== null; // the thread's empty state depends on both
  const onExample = useCallback((text: string) => setSeed({ text, n: Date.now() }), []);

  const deleteSource = useCallback(async (sourceId: string) => {
    const { error } = await api.DELETE("/v1/notebooks/{notebook_id}/sources/{source_id}", {
      params: { path: { notebook_id: id, source_id: sourceId } },
    });
    if (error) { toast(t("src.deleteFailed")); return; } // #365: never a silent no-op
    setSelected(null);
    await loadSources();
  }, [id, loadSources, t]);

  const retrySource = useCallback(async (sourceId: string) => {
    const { error } = await api.POST("/v1/notebooks/{notebook_id}/sources/{source_id}/retry", {
      params: { path: { notebook_id: id, source_id: sourceId } },
    });
    if (error) { toast(t("src.retryFailed")); return; }
    await loadSources(); // queued again: the list polls until it is ready or fails
  }, [id, loadSources, t]);

  if (missing) return <MissingNotebook />;

  return (
    <>
      <SiteHeader right={<UserMenu extra={<Link href="/app" className="hide-sm">{t("ws.all")}</Link>} />} />
      <main id="main" className={styles.grid}>
        <aside className={styles.sources} aria-label={t("ws.docs")}>
          <NbCrumbs nb={nb} />
          <NotebookHeader nb={nb} setNb={setNb} canEdit={canEdit} editing={editingTitle} setEditing={setEditingTitle}
            onShare={() => setSharing(true)} onDelete={() => setDeleting(true)} />
          <SourcesPanel notebookId={id} sources={sources} loaded={ready} canEdit={canEdit}
            onChange={loadSources} onDelete={deleteSource} onRetry={retrySource}
            onReview={(sourceId) => { switchTab("review"); setPrefer({ id: sourceId, n: Date.now() }); }} />
        </aside>

        <section className={styles.chat} aria-label={tab === "ask" ? t("ws.qa") : t("ws.modeReview")}>
          <div role="tablist" aria-label={t("ws.mode")} className={styles.modes}>
            <button type="button" role="tab" aria-selected={tab === "ask"} onClick={() => switchTab("ask")} data-testid="mode-ask">
              {t("ws.modeAsk")}
            </button>
            <button type="button" role="tab" aria-selected={tab === "review"} onClick={() => switchTab("review", reviewId)} data-testid="mode-review">
              {t("ws.modeReview")}
            </button>
          </div>
          {tab === "ask" ? (
            <>
              <Thread answers={ready ? answers : null} pending={pending} selected={selected} onSelect={setSelected}
                hasMore={hasMore} onLoadEarlier={loadEarlier}>
                <GettingStarted sources={sources} canEdit={canEdit} onExample={onExample} onReview={() => switchTab("review")} />
              </Thread>
              <AskBox notebookId={id} disabledReason={askBlocker(sources, sourcesLoaded, t)} seed={seed}
                onAsk={onAsk} onAnswer={onAnswer} onFail={onFail} className={styles.ask} />
            </>
          ) : (
            <div className={styles.thread}>
              <ReviewPanel notebookId={id} sources={sources} canEdit={canEdit} selected={selected}
                onSelect={setSelected} reviewId={reviewId}
                onReviewChange={(r) => { setReviewId(r); switchTab("review", r); }}
                onSourcesChanged={loadSources} prefer={prefer} />
            </div>
          )}
        </section>

        <SourceViewer notebookId={id} selected={selected} onClose={() => setSelected(null)} />
      </main>
      {sharing && nb && <ShareDialog notebookId={id} isOwner={nb.role === "owner"} onClose={() => setSharing(false)} />}
      {deleting && nb && <DeleteNotebook nb={nb} onClose={() => setDeleting(false)} />}
    </>
  );
}

function TitleEditor({ nb, onDone }: { nb: Notebook; onDone: (n: Notebook | null) => void }) {
  const { t } = useT();
  const [title, setTitle] = useState(nb.title);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await api.PATCH("/v1/notebooks/{notebook_id}", { params: { path: { notebook_id: nb.id } }, body: { title } });
    setBusy(false);
    if (error || !data) return setErr(errorText(error));
    onDone(data);
  }
  return (
    <form onSubmit={save} style={{ display: "grid", gap: 8, marginBottom: 12 }}>
      <input autoFocus required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} aria-label={t("ws.nbName")}
        onKeyDown={(e) => { if (e.key === "Escape") onDone(null); }} data-testid="title-input" />
      <div className={ui.row}>
        <button type="submit" className={`btn ${ui.btnSmall}`} disabled={busy} aria-busy={busy} data-testid="title-save">{busy ? t("common.saving") : t("common.save")}</button>
        <button type="button" className={`btn btn-quiet ${ui.btnSmall}`} onClick={() => onDone(null)}>{t("common.cancel")}</button>
      </div>
      {err && <p className="error" role="alert">{err}</p>}
    </form>
  );
}

function DeleteNotebook({ nb, onClose }: { nb: Notebook; onClose: () => void }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setErr(null);
    const { error } = await api.DELETE("/v1/notebooks/{notebook_id}", { params: { path: { notebook_id: nb.id } } });
    if (error) {
      setBusy(false);
      return setErr(errorText(error)); // #317: say what really went wrong, stay on the page
    }
    handOffUndo({ id: nb.id, title: nb.title }); // the list page offers «Отменить»
    window.location.assign("/app");
  }
  return (
    <Dialog title={t("dash.deleteTitle")} onClose={onClose}>
      <p>{t("dash.deleteText", { title: nb.title })}</p>
      {err && <p className="error" role="alert">{err}</p>}
      <div className={ui.row}>
        <button type="button" className={`btn ${ui.btnDanger}`} onClick={() => void go()} disabled={busy} aria-busy={busy}
          data-testid="remove-confirm">
          {busy ? t("dash.deleting") : t("dash.delete")}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onClose}>{t("common.cancel")}</button>
      </div>
    </Dialog>
  );
}

type Tab = "ask" | "review";

const BUSY = new Set(["queued", "processing"]);

/**
 * The notebook's documents. Polls fast while one is being read, slowly while a failed one waits
 * for its automatic retry, and says out loud (toast) when a document becomes ready or fails.
 */
function useSources(id: string) {
  const { t, tn } = useT();
  const [sources, setSources] = useState<Source[]>([]);
  const [sourcesLoaded, setLoaded] = useState(false);
  const seen = useRef<Map<string, Source["status"]> | null>(null);

  const loadSources = useCallback(async () => {
    const { data } = await api.GET("/v1/notebooks/{notebook_id}/sources", { params: { path: { notebook_id: id } } })
      .catch(() => ({ data: undefined }));
    if (!data) return [];
    if (seen.current) announce(seen.current, data.items, t, tn);
    seen.current = new Map(data.items.map((s) => [s.id, s.status]));
    setSources(data.items);
    setLoaded(true);
    return data.items;
  }, [id, t, tn]);

  useEffect(() => { void loadSources(); }, [loadSources]);

  useEffect(() => {
    const busy = sources.some((s) => BUSY.has(s.status));
    if (!busy && !sources.some((s) => s.status === "failed_retryable")) return;
    const t = setTimeout(() => void loadSources(), busy ? 1500 : 10_000);
    return () => clearTimeout(t);
  }, [sources, loadSources]);

  return { sources, sourcesLoaded, loadSources };
}

function announce(before: Map<string, Source["status"]>, now: Source[], t: T, tn: TN) {
  for (const s of now) {
    const was = before.get(s.id);
    if (!was || was === s.status || s.status === "queued" || s.status === "processing") continue;
    if (s.status === "ready") {
      toast(t("ws.srcReady", { title: shortTitle(s.title), count: tn("cnt.chunk", s.chunk_count) }));
    } else if (s.status === "failed") {
      toast(t("ws.srcFailed", { title: shortTitle(s.title) }));
    }
  }
}

/** Why the question box is locked, in words; null when questions can be asked. */
function askBlocker(sources: Source[], loaded: boolean, t: T): string | null {
  if (!loaded) return t("ws.blockLoading");
  if (sources.some((s) => s.status === "ready")) return null;
  if (sources.some((s) => BUSY.has(s.status))) return t("ws.blockBusy");
  return t("ws.blockEmpty");
}

const PAGE = 20;

/** Open on the latest answer (or ?answer=<id>), then follow the pending card and each new answer. */
function useFollowNewest(box: React.RefObject<HTMLDivElement | null>, count: number, pending: string | null,
  restored: React.MutableRefObject<boolean>) {
  const seen = useRef(-1);
  useEffect(() => {
    const el = box.current;
    if (!el || count < 0) return;
    const before = seen.current;
    seen.current = count;
    if (restored.current) { restored.current = false; return; } // earlier answers went on top
    if (before < 0) {
      // ?answer=<id> (from search, #275): open on that answer and mark it; otherwise on the latest
      const target = new URLSearchParams(window.location.search).get("answer");
      const hit = target ? el.querySelector<HTMLElement>(`[data-answer-id="${CSS.escape(target)}"]`) : null;
      if (hit) {
        hit.scrollIntoView({ block: "start" });
        hit.dataset.found = "true";
      } else el.scrollTop = el.scrollHeight;
    } else if (pending || count > before) {
      (el.lastElementChild as HTMLElement | null)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [box, count, pending, restored]);
}

/** #367: earlier answers are added above; the reader stays on the answer they were looking at. */
function useLoadEarlier(box: React.RefObject<HTMLDivElement | null>, count: number, onLoad: () => Promise<void>) {
  const fromBottom = useRef<number | null>(null);
  const restored = useRef(false);
  const [loading, setLoading] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || fromBottom.current === null) return;
    el.scrollTop = el.scrollHeight - fromBottom.current;
    fromBottom.current = null;
    restored.current = true;
  }, [box, count]);
  const load = async () => {
    const el = box.current;
    if (!el || loading) return;
    setLoading(true);
    fromBottom.current = el.scrollHeight - el.scrollTop;
    try { await onLoad(); } finally { setLoading(false); }
  };
  return { load, loading, restored };
}

/** The answers, the one being written, and the scrolling that keeps the newest in view. */
function Thread({ answers, pending, selected, onSelect, hasMore, onLoadEarlier, children }: {
  answers: Answer[] | null; pending: string | null; selected: Selected | null;
  onSelect: (s: Selected) => void; hasMore: boolean; onLoadEarlier: () => Promise<void>; children: React.ReactNode;
}) {
  const { t } = useT();
  const box = useRef<HTMLDivElement>(null);
  const count = answers?.length ?? -1;
  const earlier = useLoadEarlier(box, count, onLoadEarlier);
  useFollowNewest(box, count, pending, earlier.restored);

  if (answers === null) {
    return (
      <div className={styles.thread}>
        <Loading label={t("ws.loadingAnswers")} style={{ display: "grid", gap: 28 }}>
          {[0, 1].map((i) => (
            <div key={i} style={{ display: "grid", gap: 12, maxWidth: "72ch" }}>
              <Skeleton h={18} w="55%" />
              <SkeletonText lines={3} />
            </div>
          ))}
        </Loading>
      </div>
    );
  }
  return (
    <div className={styles.thread} ref={box} aria-live="polite">
      {hasMore && (
        <button type="button" className={styles.earlier} onClick={() => void earlier.load()} disabled={earlier.loading}
          aria-busy={earlier.loading} data-testid="answers-earlier">
          {earlier.loading ? t("ws.earlierLoading") : t("ws.earlier")}
        </button>
      )}
      {answers.length === 0 && !pending && children}
      {answers.map((a) => <AnswerView key={a.id} answer={a} selected={selected} onSelect={onSelect} />)}
      {pending && <PendingAnswer question={pending} />}
    </div>
  );
}

function canEditRole(nb: Notebook | null): boolean {
  return nb?.role === "owner" || nb?.role === "editor";
}

function MissingNotebook() {
  const { t } = useT();
  return (
    <>
      <SiteHeader right={<UserMenu extra={<Link href="/app">{t("ws.all")}</Link>} />} />
      <main id="main" className="wrap" style={{ paddingTop: 64, maxWidth: 560 }}>
        <h1>{t("ws.missing")}</h1>
        <p className="muted">{t("ws.missingText")}</p>
        <Link href="/app" className="btn">{t("ws.toMine")}</Link>
      </main>
    </>
  );
}

function NotebookHeader({ nb, setNb, canEdit, editing, setEditing, onShare, onDelete }: {
  nb: Notebook | null; setNb: (n: Notebook) => void; canEdit: boolean; editing: boolean;
  setEditing: (v: boolean) => void; onShare: () => void; onDelete: () => void;
}) {
  const { t } = useT();
  if (!nb) {
    return (
      <Loading label={t("ws.opening")} className={styles.nbSkeleton}>
        <h1 className={styles.title} style={{ margin: 0 }}><span className="sr-only">{t("ws.notebook")}</span><Skeleton h={30} w="80%" /></h1>
        <Skeleton h={14} w="45%" />
        <Skeleton h={14} w="70%" />
      </Loading>
    );
  }
  return (
    <>
      {editing ? (
        <TitleEditor nb={nb} onDone={(next) => { if (next) setNb(next); setEditing(false); }} />
      ) : (
        <h1 className={styles.title}>{nb.title}</h1>
      )}
      <div className={styles.nbMeta}>
        <span className="muted">{t("ws.role", { role: t(`role.${nb.role}`) })}</span>
        <div className={styles.nbActions}>
          <button type="button" className={ui.linkBtn} onClick={onShare} data-testid="nb-share">
            {nb.role === "owner" ? t("ws.share") : t("ws.members")}
          </button>
          <MoreMenu name={nb.title} testId="ws-menu" items={[
            ...(canEdit ? [{ label: t("ws.rename"), onSelect: () => setEditing(true), testId: "nb-rename" }] : []),
            { label: t("more.copyLink"), onSelect: () => void copyText(location.origin + location.pathname, t("more.linkCopied")), testId: "nb-copy-link" },
            ...(nb.role === "owner" ? [{ label: t("ws.delete"), onSelect: onDelete, danger: true, testId: "ws-delete" }] : []),
          ]} />
        </div>
      </div>
    </>
  );
}

function NbCrumbs({ nb }: { nb: Notebook | null }) {
  const { t } = useT();
  return <Crumbs testId="nb-crumbs" fallback="/app" trail={[{ href: "/app", label: t("crumb.home") }, { label: nb?.title ?? t("crumb.notebook") }]} />;
}
