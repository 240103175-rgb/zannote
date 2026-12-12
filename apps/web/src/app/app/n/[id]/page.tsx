"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SourcesPanel } from "@/components/SourcesPanel";
import { AnswerView } from "@/components/AnswerView";
import { SourceViewer, type Selected } from "@/components/SourceViewer";
import { AskBox } from "@/components/AskBox";
import { ReviewPanel } from "@/components/ReviewPanel";
import { api, type Answer, type Notebook, type Source, type LibraryItem } from "@/lib/api/client";
import styles from "./workspace.module.css";

export default function Workspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [nb, setNb] = useState<Notebook | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [tab, setTab] = useState<Tab>("ask");
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [library, setLibrary] = useState<LibraryItem[]>([]);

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
      if (response.status === 401) window.location.href = "/login";
      setNb(data ?? null);
    });
    api.GET("/v1/notebooks/{notebook_id}/answers", { params: { path: { notebook_id: id }, query: { limit: 20 } } })
      .then(({ data }) => setAnswers((data?.items ?? []).reverse()));
    void loadSources();
    api.GET("/v1/library").then(({ data }) => setLibrary(data?.items ?? []));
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

  const libraryReady = library.some((l) => l.status === "ready");
  const readyCount = sources.filter((s) => s.status === "ready").length + (libraryReady ? 1 : 0);
  const canEdit = canEditRole(nb);

  return (
    <>
      <SiteHeader right={<Link href="/app">Все блокноты</Link>} />
      <main className={styles.grid}>
        <aside className={styles.sources} aria-label="Источники">
          <h1 className={styles.title}>{nb?.title}</h1>
          <SourcesPanel notebookId={id} sources={sources} library={library} canEdit={canEdit} onChange={loadSources} />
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
                      ? "Добавьте хотя бы один документ слева, затем задайте вопрос."
                      : "Спросите о законе или о своих документах — ответ будет со ссылками на статьи."}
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
              <ReviewPanel notebookId={id} sources={sources} libraryReady={libraryReady} canEdit={canEdit} selected={selected}
                onSelect={setSelected} reviewId={reviewId}
                onReviewChange={(r) => { setReviewId(r); switchTab("review", r); }} />
            </div>
          )}
        </section>

        <SourceViewer notebookId={id} selected={selected} onClose={() => setSelected(null)} />
      </main>
    </>
  );
}

type Tab = "ask" | "review";

function canEditRole(nb: Notebook | null): boolean {
  return nb?.role === "owner" || nb?.role === "editor";
}
