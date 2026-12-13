"use client";

import { useEffect, useRef, useState } from "react";
import { api, type Chunk, type Citation } from "@/lib/api/client";
import { highlightSupport } from "@/lib/text";
import styles from "./SourceViewer.module.css";

/** Same breakpoint as workspace.module.css: below it the three panes stack. */
const STACKED = "(max-width: 1080px)";

export type Selected = { citation: Citation; claim: string };

/** Opens the cited fragment and puts the highlighter on the sentence that supports the claim. */
export function SourceViewer({ notebookId, selected, onClose }: {
  notebookId: string; selected: Selected | null; onClose: () => void;
}) {
  const [chunk, setChunk] = useState<Chunk | null>(null);
  const ref = useRef<HTMLElement>(null);
  // In the one-column layout (phones, narrow windows) the viewer sits below the whole report, so
  // a tapped citation would open off-screen. Bring it into view and remember where the reader was.
  const returnTo = useRef<number | null>(null);

  useEffect(() => {
    if (!chunk || !ref.current || !window.matchMedia(STACKED).matches) return;
    if (returnTo.current === null) returnTo.current = window.scrollY;
    ref.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [chunk]);

  const close = () => {
    onClose();
    if (returnTo.current !== null) window.scrollTo({ top: returnTo.current });
    returnTo.current = null;
  };

  useEffect(() => {
    if (!selected) return;
    api.GET("/v1/notebooks/{notebook_id}/chunks/{chunk_id}", {
      params: { path: { notebook_id: notebookId, chunk_id: selected.citation.chunk_id } },
    }).then(({ data }) => setChunk(data ?? null));
  }, [notebookId, selected]);

  if (!selected) {
    return (
      <aside className={styles.viewer} aria-label="Источник">
        <p className="muted">Нажмите на ссылку в ответе, чтобы увидеть пункт закона, на который он опирается.</p>
      </aside>
    );
  }
  const segs = chunk ? highlightSupport(chunk.text, selected.claim) : [];
  return (
    <aside ref={ref} className={styles.viewer} aria-label="Источник" data-testid="viewer">
      <div className={styles.head}>
        <div>
          <p className={styles.doc}>{selected.citation.source_title}</p>
          <h2 className={styles.path}>{selected.citation.path.replaceAll(" > ", ", ")}</h2>
        </div>
        <button type="button" className="btn btn-quiet" onClick={close}>Закрыть</button>
      </div>
      <p className="law">
        {segs.map((s, i) => (s.hit ? <mark key={i} className="cited">{s.text}</mark> : <span key={i}>{s.text}</span>))}
      </p>
    </aside>
  );
}
