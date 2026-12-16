"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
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
import { UserMenu } from "@/components/UserMenu";
import ui from "@/components/ui.module.css";
import { api, errorText, type Answer, type Notebook, type Source } from "@/lib/api/client";
import { ROLE_RU, plural, shortTitle } from "@/lib/text";
import { toast } from "@/lib/toast";
import styles from "./workspace.module.css";

export default function Workspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [nb, setNb] = useState<Notebook | null>(null);
  const { sources, sourcesLoaded, loadSources } = useSources(id);
  const [answers, setAnswers] = useState<Answer[] | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [seed, setSeed] = useState<Seed | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [tab, setTab] = useState<Tab>("ask");
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [deleting, setDeleting] = useState(false);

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
    api.GET("/v1/notebooks/{notebook_id}/answers", { params: { path: { notebook_id: id }, query: { limit: 20 } } })
      .then(({ data }) => setAnswers((data?.items ?? []).reverse()))
      .catch(() => setAnswers([]));
  }, [id]);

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
    await api.DELETE("/v1/notebooks/{notebook_id}/sources/{source_id}", {
      params: { path: { notebook_id: id, source_id: sourceId } },
    });
    setSelected(null);
    await loadSources();
  }, [id, loadSources]);

  if (missing) return <MissingNotebook />;

  return (
    <>
      <SiteHeader right={<UserMenu extra={<Link href="/app" className="hide-sm">Все блокноты</Link>} />} />
      <main id="main" className={styles.grid}>
        <aside className={styles.sources} aria-label="Документы">
          <Link href="/app" className={styles.crumb}>← Все блокноты</Link>
          <NotebookHeader nb={nb} setNb={setNb} canEdit={canEdit} editing={editingTitle} setEditing={setEditingTitle}
            onShare={() => setSharing(true)} onDelete={() => setDeleting(true)} />
          <SourcesPanel notebookId={id} sources={sources} loaded={ready} canEdit={canEdit}
            onChange={loadSources} onDelete={deleteSource} />
        </aside>

        <section className={styles.chat} aria-label={tab === "ask" ? "Вопросы и ответы" : "Проверка договора"}>
          <div role="tablist" aria-label="Режим" className={styles.modes}>
            <button type="button" role="tab" aria-selected={tab === "ask"} onClick={() => switchTab("ask")} data-testid="mode-ask">
              Вопросы по закону
            </button>
            <button type="button" role="tab" aria-selected={tab === "review"} onClick={() => switchTab("review", reviewId)} data-testid="mode-review">
              Проверка договора
            </button>
          </div>
          {tab === "ask" ? (
            <>
              <Thread answers={ready ? answers : null} pending={pending} selected={selected} onSelect={setSelected}>
                <GettingStarted sources={sources} canEdit={canEdit} onExample={onExample} onReview={() => switchTab("review")} />
              </Thread>
              <AskBox notebookId={id} disabledReason={askBlocker(sources, sourcesLoaded)} seed={seed}
                onAsk={onAsk} onAnswer={onAnswer} onFail={onFail} className={styles.ask} />
            </>
          ) : (
            <div className={styles.thread}>
              <ReviewPanel notebookId={id} sources={sources} canEdit={canEdit} selected={selected}
                onSelect={setSelected} reviewId={reviewId}
                onReviewChange={(r) => { setReviewId(r); switchTab("review", r); }}
                onSourcesChanged={loadSources} />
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
      <input autoFocus required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Название блокнота"
        onKeyDown={(e) => { if (e.key === "Escape") onDone(null); }} data-testid="title-input" />
      <div className={ui.row}>
        <button type="submit" className={`btn ${ui.btnSmall}`} disabled={busy} aria-busy={busy} data-testid="title-save">Сохранить</button>
        <button type="button" className={`btn btn-quiet ${ui.btnSmall}`} onClick={() => onDone(null)}>Отмена</button>
      </div>
      {err && <p className="error" role="alert">{err}</p>}
    </form>
  );
}

function DeleteNotebook({ nb, onClose }: { nb: Notebook; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    await api.DELETE("/v1/notebooks/{notebook_id}", { params: { path: { notebook_id: nb.id } } });
    window.location.assign("/app");
  }
  return (
    <Dialog title="Удалить блокнот?" onClose={onClose}>
      <p>Блокнот «{nb.title}» со всеми документами, ответами и проверками будет удалён для всех участников.</p>
      <div className={ui.row}>
        <button type="button" className={`btn ${ui.btnDanger}`} onClick={() => void go()} disabled={busy} aria-busy={busy}>
          {busy ? "Удаляем…" : "Удалить"}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onClose}>Отмена</button>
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
  const [sources, setSources] = useState<Source[]>([]);
  const [sourcesLoaded, setLoaded] = useState(false);
  const seen = useRef<Map<string, Source["status"]> | null>(null);

  const loadSources = useCallback(async () => {
    const { data } = await api.GET("/v1/notebooks/{notebook_id}/sources", { params: { path: { notebook_id: id } } })
      .catch(() => ({ data: undefined }));
    if (!data) return [];
    if (seen.current) announce(seen.current, data.items);
    seen.current = new Map(data.items.map((s) => [s.id, s.status]));
    setSources(data.items);
    setLoaded(true);
    return data.items;
  }, [id]);

  useEffect(() => { void loadSources(); }, [loadSources]);

  useEffect(() => {
    const busy = sources.some((s) => BUSY.has(s.status));
    if (!busy && !sources.some((s) => s.status === "failed_retryable")) return;
    const t = setTimeout(() => void loadSources(), busy ? 1500 : 10_000);
    return () => clearTimeout(t);
  }, [sources, loadSources]);

  return { sources, sourcesLoaded, loadSources };
}

function announce(before: Map<string, Source["status"]>, now: Source[]) {
  for (const s of now) {
    const was = before.get(s.id);
    if (!was || was === s.status || s.status === "queued" || s.status === "processing") continue;
    if (s.status === "ready") {
      toast(`«${shortTitle(s.title)}» готов: ${plural(s.chunk_count, "фрагмент", "фрагмента", "фрагментов")}. Можно спрашивать.`);
    } else if (s.status === "failed") {
      toast(`Не удалось обработать «${shortTitle(s.title)}». Подробности — в списке документов.`);
    }
  }
}

/** Why the question box is locked, in words; null when questions can be asked. */
function askBlocker(sources: Source[], loaded: boolean): string | null {
  if (!loaded) return "Загружаем документы…";
  if (sources.some((s) => s.status === "ready")) return null;
  if (sources.some((s) => BUSY.has(s.status))) return "Подождите: документ ещё обрабатывается…";
  return "Сначала добавьте документ — закон или договор";
}

/** The answers, the one being written, and the scrolling that keeps the newest in view. */
function Thread({ answers, pending, selected, onSelect, children }: {
  answers: Answer[] | null; pending: string | null; selected: Selected | null;
  onSelect: (s: Selected) => void; children: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const count = answers?.length ?? -1;
  const seen = useRef(-1);

  // open on the latest answer; afterwards follow the pending card and each new answer
  // (a failed question only removes the pending card: nothing new to scroll to)
  useEffect(() => {
    const el = box.current;
    if (!el || count < 0) return;
    const before = seen.current;
    seen.current = count;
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
  }, [count, pending]);

  if (answers === null) {
    return (
      <div className={styles.thread}>
        <Loading label="Загружаем ответы…" style={{ display: "grid", gap: 28 }}>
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
  return (
    <>
      <SiteHeader right={<UserMenu extra={<Link href="/app">Все блокноты</Link>} />} />
      <main id="main" className="wrap" style={{ paddingTop: 64, maxWidth: 560 }}>
        <h1>Блокнот не найден</h1>
        <p className="muted">Его удалили, или у вас нет доступа. Попросите владельца прислать приглашение.</p>
        <Link href="/app" className="btn">К моим блокнотам</Link>
      </main>
    </>
  );
}

function NotebookHeader({ nb, setNb, canEdit, editing, setEditing, onShare, onDelete }: {
  nb: Notebook | null; setNb: (n: Notebook) => void; canEdit: boolean; editing: boolean;
  setEditing: (v: boolean) => void; onShare: () => void; onDelete: () => void;
}) {
  if (!nb) {
    return (
      <Loading label="Открываем блокнот…" className={styles.nbSkeleton}>
        <h1 className={styles.title} style={{ margin: 0 }}><span className="sr-only">Блокнот</span><Skeleton h={30} w="80%" /></h1>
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
        <span className="muted">Ваша роль: {ROLE_RU[nb.role]}</span>
        <div className={styles.nbActions}>
          <button type="button" className={ui.linkBtn} onClick={onShare} data-testid="nb-share">
            {nb.role === "owner" ? "Поделиться" : "Участники"}
          </button>
          {canEdit && <button type="button" className={ui.linkBtn} onClick={() => setEditing(true)} data-testid="nb-rename">Переименовать</button>}
          {nb.role === "owner" && <button type="button" className={ui.linkDanger} onClick={onDelete}>Удалить</button>}
        </div>
      </div>
    </>
  );
}
