"use client";

import { memo, useState } from "react";
import { api, errorText, type Source } from "@/lib/api/client";
import { plural } from "@/lib/text";
import { Loading, Skeleton, Spinner } from "./Skeleton";
import styles from "./SourcesPanel.module.css";

/** Where the document is in its pipeline, said in words a lawyer uses, with an icon per state. */
function StatusLine({ s }: { s: Source }) {
  if (s.status === "ready") {
    return (
      <span className={styles.status} data-tone="ok">
        <span className={styles.icon} aria-hidden="true">✓</span>
        Готов · {plural(s.chunk_count, "фрагмент", "фрагмента", "фрагментов")}
      </span>
    );
  }
  if (s.status === "processing" || s.status === "queued") {
    return (
      <>
        <span className={styles.status} data-tone="busy">
          {s.status === "processing"
            ? <><Spinner /> Читаем и делим на статьи…</>
            : <><span className={styles.queued} aria-hidden="true" /> В очереди…</>}
        </span>
        <span className="indeterminate" aria-hidden="true" />
      </>
    );
  }
  if (s.status === "failed_retryable") {
    return (
      <span className={styles.status} data-tone="warn">
        <Spinner /> Сервис недоступен, повторим сами
      </span>
    );
  }
  return (
    <span className={styles.status} data-tone="bad">
      <span className={styles.icon} aria-hidden="true">!</span> Не удалось обработать
    </span>
  );
}

type Mode = "adilet" | "file" | "text";

/** The codes people ask about most: one tap fills the link instead of hunting for it on adilet. */
export const POPULAR_LAWS: { label: string; url: string }[] = [
  { label: "Трудовой кодекс", url: "https://adilet.zan.kz/rus/docs/K1500000414" },
  { label: "ГК, общая часть", url: "https://adilet.zan.kz/rus/docs/K940001000_" },
  { label: "ГК, особенная часть", url: "https://adilet.zan.kz/rus/docs/K990000409_" },
  { label: "КоАП", url: "https://adilet.zan.kz/rus/docs/K1400000235" },
  { label: "О защите прав потребителей", url: "https://adilet.zan.kz/rus/docs/Z100000274_" },
];
const TAB_LABEL: Record<Mode, string> = { adilet: "adilet.zan.kz", file: "Файл", text: "Текст" };

/** Source errors are stable codes from the API; say what happened and what to do. */
export function sourceError(code: string): string {
  if (code === "empty_document") return "В документе не нашлось текста. Если это скан — загрузите версию с текстовым слоем или вставьте текст.";
  if (code === "document_too_large") return "Документ слишком большой. Разбейте его на части.";
  if (code === "unsupported_url" || code === "private_address") return "Эту ссылку нельзя загрузить. Нужна ссылка на документ с adilet.zan.kz.";
  if (code === "fetch_http_404") return "Документ по ссылке не найден. Проверьте адрес.";
  if (code.startsWith("fetch_")) return "Сайт с документом не ответил. Попробуйте позже или вставьте текст.";
  return "Не удалось обработать документ. Попробуйте ещё раз или вставьте текст.";
}

async function submitSource(
  notebookId: string, mode: Mode, f: { url: string; title: string; text: string; file: File | null },
): Promise<unknown> {
  const path = { notebook_id: notebookId };
  if (mode === "adilet") {
    return (await api.POST("/v1/notebooks/{notebook_id}/sources/url", { params: { path }, body: { kind: "adilet", url: f.url } })).error;
  }
  if (mode === "text") {
    return (await api.POST("/v1/notebooks/{notebook_id}/sources/text", { params: { path }, body: { title: f.title, text: f.text } })).error;
  }
  if (!f.file) return undefined;
  const form = new FormData();
  form.append("file", f.file);
  return (await api.POST("/v1/notebooks/{notebook_id}/sources/file", {
    params: { path }, body: form as never, bodySerializer: (b) => b as unknown as FormData,
  })).error;
}

function SourceItem({ source: s, confirming, onConfirm, onDelete }: {
  source: Source; confirming: boolean; onConfirm: (id: string | null) => void;
  onDelete?: (sourceId: string) => Promise<void>;
}) {
  return (
    <li data-status={s.status} data-testid="source">
      <span className={styles.name}>{s.title}</span>
      <StatusLine s={s} />
      {s.error && s.status === "failed" && <span className="error">{sourceError(s.error)}</span>}
      {onDelete && (
        confirming ? (
          <span className={styles.confirm}>
            Удалить документ?{" "}
            <button type="button" onClick={() => { onConfirm(null); void onDelete(s.id); }} data-testid="src-delete-yes">Да</button>
            <button type="button" onClick={() => onConfirm(null)}>Нет</button>
          </span>
        ) : (
          <button type="button" className={styles.del} onClick={() => onConfirm(s.id)} aria-label={`Удалить ${s.title}`} data-testid="src-delete">
            Удалить
          </button>
        )
      )}
    </li>
  );
}

function SourceFields({ mode, url, setUrl, title, setTitle, text, setText, setFile }: {
  mode: Mode; url: string; setUrl: (v: string) => void; title: string; setTitle: (v: string) => void;
  text: string; setText: (v: string) => void; setFile: (f: File | null) => void;
}) {
  return (
    <>
      {mode === "adilet" && (
        <>
          <input type="url" required value={url} onChange={(e) => setUrl(e.target.value)}
            placeholder="https://adilet.zan.kz/rus/docs/K1500000414" aria-label="Ссылка на документ" data-testid="src-url" />
          <div className={styles.presets} role="group" aria-label="Популярные законы">
            {POPULAR_LAWS.map((l) => (
              <button key={l.url} type="button" aria-pressed={url === l.url} onClick={() => setUrl(l.url)}
                data-testid="law-preset">
                {l.label}
              </button>
            ))}
          </div>
        </>
      )}
      {mode === "file" && (
        <>
          <input type="file" required accept=".pdf,.docx" aria-label="Файл"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <span className={styles.hint}>PDF или DOCX. Скан без текстового слоя не распознаётся.</span>
        </>
      )}
      {mode === "text" && (
        <>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Название" aria-label="Название" data-testid="src-title" />
          <textarea required minLength={20} rows={6} value={text} onChange={(e) => setText(e.target.value)}
            placeholder="Вставьте текст закона или договора" aria-label="Текст" data-testid="src-text" />
        </>
      )}
    </>
  );
}

function SourcesSkeleton() {
  return (
    <Loading label="Загружаем документы блокнота…">
      <h2 className={styles.heading} aria-hidden="true">Документы</h2>
      <ul className={styles.list}>
        {[78, 64].map((w) => (
          <li key={w} style={{ gap: 8, paddingBlock: 2 }}>
            <Skeleton w={`${w}%`} h={16} />
            <Skeleton w="42%" h={12} />
          </li>
        ))}
      </ul>
    </Loading>
  );
}

/** Adding a document. Phones: once the notebook has documents the form folds away behind a button. */
function AddSource({ notebookId, hasSources, onChange }: {
  notebookId: string; hasSources: boolean; onChange: () => Promise<unknown>;
}) {
  const [mode, setMode] = useState<Mode>("adilet");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const error = await submitSource(notebookId, mode, { url, title, text, file });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setUrl(""); setTitle(""); setText(""); setFile(null);
    setFormOpen(false);
    await onChange();
  }

  const folded = hasSources && !formOpen;
  return (
    <>
      {folded && (
        <button type="button" className={`btn btn-quiet ${styles.open}`} onClick={() => setFormOpen(true)}
          aria-expanded={false} data-testid="src-open">
          + Добавить документ
        </button>
      )}
      <form onSubmit={add} className={styles.form} data-folded={folded}>
        <div role="tablist" aria-label="Тип документа" className={styles.tabs}>
          {(["adilet", "file", "text"] as Mode[]).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
              data-testid={`tab-${m}`}>
              {TAB_LABEL[m]}
            </button>
          ))}
        </div>
        <SourceFields mode={mode} url={url} setUrl={setUrl} title={title} setTitle={setTitle}
          text={text} setText={setText} setFile={setFile} />
        <button className="btn btn-quiet" type="submit" disabled={busy} aria-busy={busy} data-testid="src-add">
          {busy ? (mode === "file" ? "Загружаем файл…" : "Добавляем…") : "Добавить документ"}
        </button>
        {err && <p className="error" role="alert">{err}</p>}
      </form>
    </>
  );
}

function SourcesPanelImpl({ notebookId, sources, loaded, canEdit, onChange, onDelete }: {
  notebookId: string; sources: Source[]; loaded: boolean; canEdit: boolean; onChange: () => Promise<unknown>;
  onDelete?: (sourceId: string) => Promise<void>;
}) {
  const [confirm, setConfirm] = useState<string | null>(null);
  if (!loaded) return <SourcesSkeleton />;
  return (
    <div>
      <h2 className={styles.heading}>
        Документы{sources.length > 0 && <span className={styles.count}>{sources.length}</span>}
      </h2>
      {sources.length === 0 && (
        <p className="muted" style={{ fontSize: "0.875rem", marginTop: 0 }} data-testid="sources-empty">
          {canEdit
            ? "Документов пока нет. Добавьте закон (ссылка на adilet.zan.kz) и договор — файл или текст."
            : "Документов пока нет. Их добавит владелец или редактор блокнота."}
        </p>
      )}
      <ul className={styles.list}>
        {sources.map((s) => (
          <SourceItem key={s.id} source={s} confirming={confirm === s.id} onConfirm={setConfirm}
            onDelete={canEdit ? onDelete : undefined} />
        ))}
      </ul>
      {canEdit && <AddSource notebookId={notebookId} hasSources={sources.length > 0} onChange={onChange} />}
    </div>
  );
}

export const SourcesPanel = memo(SourcesPanelImpl);
