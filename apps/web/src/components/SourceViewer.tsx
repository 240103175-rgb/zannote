"use client";

import { useEffect, useRef, useState } from "react";
import { api, type Chunk, type Citation } from "@/lib/api/client";
import { highlightSupport } from "@/lib/text";
import { Loading, SkeletonText } from "./Skeleton";
import styles from "./SourceViewer.module.css";

/** Same breakpoint as workspace.module.css: below it the three panes stack. */
export const STACKED = "(max-width: 1080px)";

export type Selected = { citation: Citation; claim: string };

/** Loads the cited fragment; a new citation never shows the previous one's text under its title. */
function useChunk(notebookId: string, chunkId: string | null) {
  const [chunk, setChunk] = useState<Chunk | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!chunkId) return;
    let live = true;
    setChunk((c) => (c?.id === chunkId ? c : null));
    setFailed(false);
    api.GET("/v1/notebooks/{notebook_id}/chunks/{chunk_id}", {
      params: { path: { notebook_id: notebookId, chunk_id: chunkId } },
    })
      .then(({ data }) => { if (!live) return; if (data) setChunk(data); else setFailed(true); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [notebookId, chunkId, attempt]);
  return { chunk: chunk?.id === chunkId ? chunk : null, failed, retry: () => setAttempt((n) => n + 1) };
}

/** Opens the cited fragment and puts the highlighter on the sentence that supports the claim. */
export function SourceViewer({ notebookId, selected, onClose }: {
  notebookId: string; selected: Selected | null; onClose: () => void;
}) {
  const { chunk, failed, retry } = useChunk(notebookId, selected?.citation.chunk_id ?? null);
  const ref = useRef<HTMLElement>(null);
  // In the one-column layout (phones, narrow windows) the viewer sits below the whole report, so
  // a tapped citation would open off-screen. Bring it into view and remember where the reader was.
  const returnTo = useRef<number | null>(null);

  useEffect(() => {
    if (!selected || !ref.current || !window.matchMedia(STACKED).matches) return;
    if (returnTo.current === null) returnTo.current = window.scrollY;
    ref.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selected]);

  const close = () => {
    onClose();
    if (returnTo.current !== null) window.scrollTo({ top: returnTo.current });
    returnTo.current = null;
  };

  if (!selected) {
    return (
      <aside className={styles.viewer} aria-label="Источник">
        <div className={styles.idle}>
          <span className={styles.idleCite} aria-hidden="true">ТК РК, Статья 54</span>
          <p className="muted">Нажмите на такую ссылку в ответе — здесь откроется пункт закона, а предложение, на которое опирается ответ, будет выделено маркером.</p>
        </div>
      </aside>
    );
  }
  return (
    <aside ref={ref} className={styles.viewer} aria-label="Источник" data-testid="viewer">
      <div className={styles.head}>
        <div>
          <p className={styles.doc}>{selected.citation.source_title}</p>
          <h2 className={styles.path}>{selected.citation.path.replaceAll(" > ", ", ")}</h2>
        </div>
        <button type="button" className="btn btn-quiet" onClick={close}>Закрыть</button>
      </div>
      <ChunkBody chunk={chunk} failed={failed} claim={selected.claim} onRetry={retry} />
    </aside>
  );
}

function ChunkBody({ chunk, failed, claim, onRetry }: {
  chunk: Chunk | null; failed: boolean; claim: string; onRetry: () => void;
}) {
  if (failed) {
    return (
      <div className={styles.failed} role="alert">
        <p>Не удалось открыть текст нормы. Проверьте интернет.</p>
        <button type="button" className="btn btn-quiet" onClick={onRetry}>Повторить</button>
      </div>
    );
  }
  if (!chunk) {
    return (
      <Loading label="Открываем текст нормы…" style={{ maxWidth: "68ch", paddingTop: 6 }}>
        <SkeletonText lines={7} gap={14} h="0.95em" />
      </Loading>
    );
  }
  return (
    <p className="law rise">
      {highlightSupport(chunk.text, claim).map((s, i) =>
        (s.hit ? <mark key={i} className="cited">{s.text}</mark> : <span key={i}>{s.text}</span>))}
    </p>
  );
}
