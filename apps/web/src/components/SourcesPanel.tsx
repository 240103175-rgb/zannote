"use client";

import { memo, useState } from "react";
import { api, errorText, type Source } from "@/lib/api/client";
import styles from "./SourcesPanel.module.css";

const STATUS: Record<string, string> = {
  queued: "в очереди", processing: "обрабатываем", ready: "готов",
  failed: "ошибка", failed_retryable: "сервис недоступен, повторим",
};

type Mode = "adilet" | "file" | "text";

function SourcesPanelImpl({ notebookId, sources, canEdit, onChange, onDelete }: {
  notebookId: string; sources: Source[]; canEdit: boolean; onChange: () => Promise<unknown>;
  onDelete?: (sourceId: string) => Promise<void>;
}) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("adilet");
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
    if (mode === "adilet") {
      ({ error } = await api.POST("/v1/notebooks/{notebook_id}/sources/url", { params: { path }, body: { kind: "adilet", url } }));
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
      {sources.length === 0 && (
        <p className="muted" style={{ fontSize: "0.875rem", marginTop: 0 }}>
          Источников пока нет. Добавьте закон (ссылка на adilet.zan.kz) и договор — файл или текст.
        </p>
      )}
      <ul className={styles.list}>
        {sources.map((s) => (
          <li key={s.id} data-status={s.status} data-testid="source">
            <span className={styles.name}>{s.title}</span>
            <span className={styles.status}>{STATUS[s.status]}{s.status === "ready" ? `, ${s.chunk_count} фрагм.` : ""}</span>
            {s.error && <span className="error">{s.error}</span>}
            {canEdit && onDelete && (
              confirm === s.id ? (
                <span className={styles.confirm}>
                  Удалить документ?{" "}
                  <button type="button" onClick={() => { setConfirm(null); void onDelete(s.id); }} data-testid="src-delete-yes">Да</button>
                  <button type="button" onClick={() => setConfirm(null)}>Нет</button>
                </span>
              ) : (
                <button type="button" className={styles.del} onClick={() => setConfirm(s.id)} aria-label={`Удалить ${s.title}`} data-testid="src-delete">
                  Удалить
                </button>
              )
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form onSubmit={add} className={styles.form}>
          <div role="tablist" aria-label="Тип источника" className={styles.tabs}>
            {(["adilet", "file", "text"] as Mode[]).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
                data-testid={`tab-${m}`}>
                {m === "adilet" ? "adilet.zan.kz" : m === "file" ? "PDF / DOCX" : "Текст"}
              </button>
            ))}
          </div>
          {mode === "adilet" && (
            <input type="url" required value={url} onChange={(e) => setUrl(e.target.value)}
              placeholder="https://adilet.zan.kz/rus/docs/K1500000414" aria-label="Ссылка на документ" />
          )}
          {mode === "file" && (
            <input type="file" required accept=".pdf,.docx" aria-label="Файл"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          )}
          {mode === "text" && (
            <>
              <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Название" aria-label="Название" data-testid="src-title" />
              <textarea required minLength={20} rows={6} value={text} onChange={(e) => setText(e.target.value)}
                placeholder="Вставьте текст закона или договора" aria-label="Текст" data-testid="src-text" />
            </>
          )}
          <button className="btn btn-quiet" type="submit" disabled={busy} data-testid="src-add">
            {busy ? "Добавляем…" : "Добавить источник"}
          </button>
          {err && <p className="error" role="alert">{err}</p>}
        </form>
      )}
    </div>
  );
}

export const SourcesPanel = memo(SourcesPanelImpl);
