"use client";

import { memo, useState } from "react";
import { api, errorText, type LibraryItem, type Source } from "@/lib/api/client";
import styles from "./SourcesPanel.module.css";

const STATUS: Record<string, string> = {
  queued: "в очереди", processing: "обрабатываем", ready: "готов",
  failed: "ошибка", failed_retryable: "сервис недоступен, повторим",
};

type Mode = "file" | "text" | "link";

function SourcesPanelImpl({ notebookId, sources, library, canEdit, onChange }: {
  notebookId: string; sources: Source[]; library: LibraryItem[]; canEdit: boolean; onChange: () => Promise<unknown>;
}) {
  const [mode, setMode] = useState<Mode>("file");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const path = { notebook_id: notebookId };

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    let error: unknown;
    if (mode === "link") {
      ({ error } = await api.POST("/v1/notebooks/{notebook_id}/sources/url", { params: { path }, body: { kind: "url", url } }));
    } else if (mode === "text") {
      ({ error } = await api.POST("/v1/notebooks/{notebook_id}/sources/text", { params: { path }, body: { title, text } }));
    } else if (file) {
      const form = new FormData();
      form.append("file", file);
      ({ error } = await api.POST("/v1/notebooks/{notebook_id}/sources/file", {
        params: { path }, body: form as never, bodySerializer: (b) => b as unknown as FormData,
      }));
    }
    setBusy(false);
    if (error) return setErr(errorText(error));
    setUrl(""); setTitle(""); setText(""); setFile(null);
    await onChange();
  }

  return (
    <div>
      {library.length > 0 && (
        <section className={styles.shelf} aria-label="Законы РК в ZanNote" data-testid="library">
          <h2>Законы РК уже внутри</h2>
          <ul>
            {library.map((l) => (
              <li key={l.id} data-status={l.status}>
                {l.title}
                {l.offline_excerpt && <span className={styles.status}> — демо-фрагменты</span>}
                {l.status !== "ready" && <span className={styles.status}> — {STATUS[l.status]}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <h2 className={styles.mine}>Ваши документы</h2>
      {sources.length === 0 && <p className={styles.empty}>Добавьте договор, устав или внутренний приказ.</p>}
      <ul className={styles.list}>
        {sources.map((s) => (
          <li key={s.id} data-status={s.status} data-testid="source">
            <span className={styles.name}>{s.title}</span>
            <span className={styles.status}>{STATUS[s.status]}{s.status === "ready" ? `, ${s.chunk_count} фрагм.` : ""}</span>
            {s.error && <span className="error">{s.error}</span>}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form onSubmit={add} className={styles.form}>
          <div role="tablist" aria-label="Тип источника" className={styles.tabs}>
            {(["file", "text", "link"] as Mode[]).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
                data-testid={`tab-${m}`}>
                {m === "file" ? "PDF / DOCX" : m === "text" ? "Текст" : "Ссылка"}
              </button>
            ))}
          </div>
          {mode === "link" && (
            <input type="url" required value={url} onChange={(e) => setUrl(e.target.value)}
              placeholder="https://… ссылка на документ" aria-label="Ссылка на документ" />
          )}
          {mode === "file" && (
            <input type="file" required accept=".pdf,.docx" aria-label="Файл"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          )}
          {mode === "text" && (
            <>
              <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Название" aria-label="Название" data-testid="src-title" />
              <textarea required minLength={20} rows={6} value={text} onChange={(e) => setText(e.target.value)}
                placeholder="Вставьте текст договора или другого документа" aria-label="Текст" data-testid="src-text" />
            </>
          )}
          <button className="btn btn-quiet" type="submit" disabled={busy} data-testid="src-add">
            {busy ? "Добавляем…" : "Добавить документ"}
          </button>
          {err && <p className="error" role="alert">{err}</p>}
        </form>
      )}
    </div>
  );
}

export const SourcesPanel = memo(SourcesPanelImpl);
