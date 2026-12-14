"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SourcesPanel } from "@/components/SourcesPanel";
import { AnswerView } from "@/components/AnswerView";
import { SourceViewer, type Selected } from "@/components/SourceViewer";
import { AskBox } from "@/components/AskBox";
import { ReviewPanel } from "@/components/ReviewPanel";
import { ShareDialog } from "@/components/ShareDialog";
import { Dialog } from "@/components/Dialog";
import { UserMenu } from "@/components/UserMenu";
import ui from "@/components/ui.module.css";
import { api, errorText, type Answer, type Notebook, type Source } from "@/lib/api/client";
import { ROLE_RU } from "@/lib/text";
import styles from "./workspace.module.css";

export default function Workspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [nb, setNb] = useState<Notebook | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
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

  const loadSources = useCallback(async () => {
    const { data } = await api.GET("/v1/notebooks/{notebook_id}/sources", { params: { path: { notebook_id: id } } });
    setSources(data?.items ?? []);
    return data?.items ?? [];
  }, [id]);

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
      .then(({ data }) => setAnswers((data?.items ?? []).reverse()));
    void loadSources();
  }, [id, loadSources]);

  // Poll while any source is still being processed.
  useEffect(() => {
    if (!sources.some((s) => s.status === "queued" || s.status === "processing")) return;
    const t = setTimeout(() => void loadSources(), 1500);
    return () => clearTimeout(t);
  }, [sources, loadSources]);

  const onAnswer = useCallback((data: Answer) => {
    setAnswers((a) => [...a, data]);
    const first = data.sentences[0];
    const c = first?.citations[0];
    if (first && c) setSelected({ citation: c, claim: first.text });
  }, []);

  const readyCount = sources.filter((s) => s.status === "ready").length;
  const canEdit = canEditRole(nb);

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
        <aside className={styles.sources} aria-label="Источники">
          <Link href="/app" className={styles.crumb}>← Все блокноты</Link>
          <NotebookHeader nb={nb} setNb={setNb} canEdit={canEdit} editing={editingTitle} setEditing={setEditingTitle}
            onShare={() => setSharing(true)} onDelete={() => setDeleting(true)} />
          <SourcesPanel notebookId={id} sources={sources} canEdit={canEdit} onChange={loadSources} onDelete={deleteSource} />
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
              <div className={styles.thread} aria-live="polite">
                {answers.length === 0 && (
                  <p className="muted">
                    {readyCount === 0
                      ? "Добавьте хотя бы один источник слева, затем задайте вопрос."
                      : "Задайте вопрос по источникам этого блокнота."}
                  </p>
                )}
                {answers.map((a) => (
                  <AnswerView key={a.id} answer={a} selected={selected} onSelect={setSelected} />
                ))}
              </div>
              <AskBox notebookId={id} disabled={readyCount === 0} onAnswer={onAnswer} className={styles.ask} />
            </>
          ) : (
            <div className={styles.thread}>
              <ReviewPanel notebookId={id} sources={sources} canEdit={canEdit} selected={selected}
                onSelect={setSelected} reviewId={reviewId}
                onReviewChange={(r) => { setReviewId(r); switchTab("review", r); }} />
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
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { data, error } = await api.PATCH("/v1/notebooks/{notebook_id}", { params: { path: { notebook_id: nb.id } }, body: { title } });
    if (error || !data) return setErr(errorText(error));
    onDone(data);
  }
  return (
    <form onSubmit={save} style={{ display: "grid", gap: 8, marginBottom: 12 }}>
      <input autoFocus required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Название блокнота"
        onKeyDown={(e) => { if (e.key === "Escape") onDone(null); }} data-testid="title-input" />
      <div className={ui.row}>
        <button type="submit" className={`btn ${ui.btnSmall}`} data-testid="title-save">Сохранить</button>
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
        <button type="button" className={`btn ${ui.btnDanger}`} onClick={() => void go()} disabled={busy}>Удалить</button>
        <button type="button" className="btn btn-quiet" onClick={onClose}>Отмена</button>
      </div>
    </Dialog>
  );
}

type Tab = "ask" | "review";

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
  if (!nb) return <h1 className={styles.title}>&nbsp;</h1>;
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
