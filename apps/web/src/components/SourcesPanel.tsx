"use client";

import { memo, useCallback, useRef, useState } from "react";
import { api, errorText, type Source } from "@/lib/api/client";
import { sourceError } from "@/lib/sourceError";
import { LawLibrary } from "./LawLibrary";
import { MoreMenu, type MoreItem, type MoreMenuHandle } from "./MoreMenu";
import { isLawSource } from "@/lib/law";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { Loading, Skeleton, Spinner } from "./Skeleton";
import styles from "./SourcesPanel.module.css";

/** Where the document is in its pipeline, said in words a lawyer uses, with an icon per state. */
function StatusLine({ s }: { s: Source }) {
  const { t, tn } = useT();
  if (s.status === "ready") {
    return (
      <span className={styles.status} data-tone="ok">
        <span className={styles.icon} aria-hidden="true">✓</span>
        {t("src.ready", { count: tn("cnt.chunk", s.chunk_count) })}
      </span>
    );
  }
  if (s.status === "processing" || s.status === "queued") {
    return (
      <>
        <span className={styles.status} data-tone="busy">
          {s.status === "processing"
            ? <><Spinner /> {t("src.processing")}</>
            : <><span className={styles.queued} aria-hidden="true" /> {t("src.queued")}</>}
        </span>
        <span className="indeterminate" aria-hidden="true" />
      </>
    );
  }
  if (s.status === "failed_retryable") {
    return (
      <span className={styles.status} data-tone="warn">
        <Spinner /> {t("src.retry")}
      </span>
    );
  }
  return (
    <span className={styles.status} data-tone="bad">
      <span className={styles.icon} aria-hidden="true">!</span> {t("src.failed")}
    </span>
  );
}

type Mode = "library" | "adilet" | "file" | "text";

/** The codes people ask about most: one tap fills the link instead of hunting for it on adilet. */
export const POPULAR_LAWS: { label: Key; url: string }[] = [
  { label: "src.lawLabor", url: "https://adilet.zan.kz/rus/docs/K1500000414" },
  { label: "src.lawCivil1", url: "https://adilet.zan.kz/rus/docs/K940001000_" },
  { label: "src.lawCivil2", url: "https://adilet.zan.kz/rus/docs/K990000409_" },
  { label: "src.lawAdmin", url: "https://adilet.zan.kz/rus/docs/K1400000235" },
  { label: "src.lawConsumer", url: "https://adilet.zan.kz/rus/docs/Z100000274_" },
];
const TAB_LABEL: Record<Mode, Key> = { library: "src.tabLibrary", adilet: "src.tabLink", file: "src.tabFile", text: "src.tabText" };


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

/** #365: a document that failed for good can be sent back to the queue (editors only). */
function useRetry(s: Source, onRetry?: (sourceId: string) => Promise<void>) {
  const [retrying, setRetrying] = useState(false);
  const canRetry = onRetry !== undefined && s.status === "failed";
  const retry = async () => {
    if (!onRetry || retrying) return;
    setRetrying(true);
    try { await onRetry(s.id); } finally { setRetrying(false); }
  };
  return { canRetry, retrying, retry };
}

function sourceMenu(s: Source, t: (k: Key) => string, acts: {
  retry?: () => void; review?: (sourceId: string) => void; confirmDelete?: () => void;
}): MoreItem[] {
  const items: MoreItem[] = [];
  if (acts.retry) items.push({ label: t("common.retry"), onSelect: acts.retry, testId: "src-retry-menu" });
  if (acts.review && s.status === "ready" && !isLawSource(s)) {
    const review = acts.review;
    items.push({ label: t("more.review"), onSelect: () => review(s.id), testId: "src-review" });
  }
  if (acts.confirmDelete) items.push({ label: t("common.delete"), onSelect: acts.confirmDelete, danger: true, testId: "src-delete" });
  return items;
}

function SourceItem({ source: s, confirming, onConfirm, onDelete, onReview, onRetry }: {
  source: Source; confirming: boolean; onConfirm: (id: string | null) => void;
  onDelete?: (sourceId: string) => Promise<void>;
  onReview?: (sourceId: string) => void;
  onRetry?: (sourceId: string) => Promise<void>;
}) {
  const { t } = useT();
  const menu = useRef<MoreMenuHandle>(null);
  const { canRetry, retrying, retry } = useRetry(s, onRetry);
  const items = sourceMenu(s, t, {
    retry: canRetry ? () => void retry() : undefined,
    review: onReview,
    confirmDelete: onDelete ? () => onConfirm(s.id) : undefined,
  });
  return (
    <li data-status={s.status} data-testid="source"
      onContextMenu={items.length ? (e) => { e.preventDefault(); menu.current?.open(); } : undefined}>
      <div className={styles.head}>
        <span className={styles.name} data-content>{s.title}</span>
        <MoreMenu ref={menu} name={s.title} items={items} testId="src-menu" />
      </div>
      <StatusLine s={s} />
      {s.error && s.status === "failed" && <span className="error">{sourceError(s.error, t)}</span>}
      {canRetry && (
        <button type="button" className={styles.retry} onClick={() => void retry()} disabled={retrying}
          aria-busy={retrying} data-testid="src-retry">
          {retrying ? <Spinner /> : null}{t("common.retry")}
        </button>
      )}
      {onDelete && confirming && (
        <span className={styles.confirm}>
          {t("src.confirm")}{" "}
          <button type="button" onClick={() => { onConfirm(null); void onDelete(s.id); }} data-testid="src-delete-yes">{t("src.yes")}</button>
          <button type="button" onClick={() => onConfirm(null)}>{t("src.no")}</button>
        </span>
      )}
    </li>
  );
}

function SourceFields({ mode, url, setUrl, title, setTitle, text, setText, setFile }: {
  mode: Mode; url: string; setUrl: (v: string) => void; title: string; setTitle: (v: string) => void;
  text: string; setText: (v: string) => void; setFile: (f: File | null) => void;
}) {
  const { t } = useT();
  return (
    <>
      {mode === "adilet" && (
        <>
          <input type="url" required value={url} onChange={(e) => setUrl(e.target.value)}
            placeholder="https://adilet.zan.kz/rus/docs/K1500000414" aria-label={t("src.urlLabel")} data-testid="src-url" />
          <div className={styles.presets} role="group" aria-label={t("src.popular")}>
            {POPULAR_LAWS.map((l) => (
              <button key={l.url} type="button" aria-pressed={url === l.url} onClick={() => setUrl(l.url)}
                data-testid="law-preset">
                {t(l.label)}
              </button>
            ))}
          </div>
        </>
      )}
      {mode === "file" && (
        <>
          <input type="file" required accept=".pdf,.docx" aria-label={t("src.file")}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <span className={styles.hint}>{t("src.fileHint")}</span>
        </>
      )}
      {mode === "text" && (
        <>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("src.title")} aria-label={t("src.title")} data-testid="src-title" />
          <textarea required minLength={20} rows={6} value={text} onChange={(e) => setText(e.target.value)}
            placeholder={t("src.textPlaceholder")} aria-label={t("src.text")} data-testid="src-text" />
        </>
      )}
    </>
  );
}

function SourcesSkeleton() {
  const { t } = useT();
  return (
    <Loading label={t("src.loading")}>
      <h2 className={styles.heading} aria-hidden="true">{t("ws.docs")}</h2>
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
function AddSource({ notebookId, sources, onChange }: {
  notebookId: string; sources: Source[]; onChange: () => Promise<unknown>;
}) {
  const { t } = useT();
  const hasSources = sources.length > 0;
  const [mode, setModeRaw] = useState<Mode>("library");
  const picked = useRef(false);
  const setMode = (m: Mode) => { picked.current = true; setModeRaw(m); };
  // Nothing indexed yet: open the text tab instead of a list with nothing to add (unless the user chose).
  const noneReady = useCallback(() => { if (!picked.current) setModeRaw("text"); }, []);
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
          {t("src.open")}
        </button>
      )}
      <form onSubmit={add} className={styles.form} data-folded={folded}>
        <div role="tablist" aria-label={t("src.kind")} className={styles.tabs}>
          {(["library", "adilet", "file", "text"] as Mode[]).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
              data-testid={`tab-${m}`}>
              {t(TAB_LABEL[m])}
            </button>
          ))}
        </div>
        {mode === "library" ? (
          <LawLibrary notebookId={notebookId} sources={sources} onNoneReady={noneReady}
            onAdded={async () => { setFormOpen(false); await onChange(); }} />
        ) : (
          <>
            <SourceFields mode={mode} url={url} setUrl={setUrl} title={title} setTitle={setTitle}
              text={text} setText={setText} setFile={setFile} />
            <button className="btn btn-quiet" type="submit" disabled={busy} aria-busy={busy} data-testid="src-add">
              {busy ? (mode === "file" ? t("src.uploading") : t("src.adding")) : t("src.add")}
            </button>
          </>
        )}
        {err && <p className="error" role="alert">{err}</p>}
      </form>
    </>
  );
}

function SourcesPanelImpl({ notebookId, sources, loaded, canEdit, onChange, onDelete, onReview, onRetry }: {
  notebookId: string; sources: Source[]; loaded: boolean; canEdit: boolean; onChange: () => Promise<unknown>;
  onDelete?: (sourceId: string) => Promise<void>;
  onReview?: (sourceId: string) => void;
  onRetry?: (sourceId: string) => Promise<void>;
}) {
  const { t } = useT();
  const [confirm, setConfirm] = useState<string | null>(null);
  if (!loaded) return <SourcesSkeleton />;
  return (
    <div>
      <h2 className={styles.heading}>
        {t("ws.docs")}{sources.length > 0 && <span className={styles.count}>{sources.length}</span>}
      </h2>
      {sources.length === 0 && (
        <p className="muted" style={{ fontSize: "0.875rem", marginTop: 0 }} data-testid="sources-empty">
          {canEdit ? t("src.emptyEdit") : t("src.emptyView")}
        </p>
      )}
      <ul className={styles.list}>
        {sources.map((s) => (
          <SourceItem key={s.id} source={s} confirming={confirm === s.id} onConfirm={setConfirm}
            onDelete={canEdit ? onDelete : undefined} onReview={canEdit ? onReview : undefined}
            onRetry={canEdit ? onRetry : undefined} />
        ))}
      </ul>
      {canEdit && <AddSource notebookId={notebookId} sources={sources} onChange={onChange} />}
    </div>
  );
}

export const SourcesPanel = memo(SourcesPanelImpl);
