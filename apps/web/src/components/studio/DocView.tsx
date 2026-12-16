"use client";

import { useEffect, useMemo, useRef } from "react";
import type { ReviewDetail } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { diffStats, diffWords } from "@/lib/redline";
import { sevOf, spans } from "@/lib/studio";
import { findingLabel } from "./NavList";
import styles from "./Studio.module.css";

export type View = "doc" | "redline" | "clean";

/**
 * The contract in the middle. "Документ": the extracted text with every reviewed clause drawn
 * by its risk; "Правки": a word-level redline of the working draft against the original;
 * "Итоговый текст": the draft as it will be exported.
 */
export function DocView({ review, draft, view, selectedId, onSelect }: {
  review: ReviewDetail; draft: { original: string; draft: string } | null; view: View;
  selectedId: string | null; onSelect: (id: string) => void;
}) {
  const { t } = useT();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!selectedId || view !== "doc") return;
    box.current?.querySelector<HTMLElement>(`[data-span-id="${CSS.escape(selectedId)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [selectedId, view]);
  const missing = review.findings.filter((f) => f.kind === "missing");
  return (
    <section className={styles.center} aria-label={t("st.viewDoc")} data-testid="studio-doc" data-view={view}>
      <div className={styles.paper} ref={box}>
        {!draft ? <p className="muted">{t("st.loading")}</p>
          : view === "doc" ? <Marked text={draft.original} review={review} selectedId={selectedId} onSelect={onSelect} />
          : view === "redline" ? <Redline a={draft.original} b={draft.draft} />
          : <pre className={styles.docText} data-content data-testid="studio-clean">{draft.draft}</pre>}
        {view === "doc" && missing.length > 0 && (
          <div className={styles.missingBox}>
            <h3>{t("st.missingHead")}</h3>
            <ul>
              {missing.map((f) => (
                <li key={f.id}>
                  <button type="button" className={styles.link} onClick={() => onSelect(f.id)} aria-current={f.id === selectedId || undefined}>
                    {findingLabel(f, t)}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <p className={styles.docNote}>{t("st.originalNote")}</p>
    </section>
  );
}

function Marked({ text, review, selectedId, onSelect }: {
  text: string; review: ReviewDetail; selectedId: string | null; onSelect: (id: string) => void;
}) {
  const { t } = useT();
  const parts = useMemo(() => spans(text, review.findings), [text, review.findings]);
  return (
    <pre className={styles.docText} data-content>
      {parts.map((p) => {
        if (!p.finding) return <span key={p.start}>{p.text}</span>;
        const f = review.findings.find((x) => x.id === p.finding!.id)!;
        const sev = sevOf(f);
        return (
          <mark key={p.start} className={styles.clauseMark} data-sev={sev} data-decision={f.decision}
            data-span-id={f.id} aria-current={f.id === selectedId || undefined} tabIndex={0} role="button"
            aria-label={`${findingLabel(f, t)} — ${t(`st.sev.${sev}` as Key)}`}
            onClick={() => onSelect(f.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(f.id); } }}>
            {p.text}
          </mark>
        );
      })}
    </pre>
  );
}

function Redline({ a, b }: { a: string; b: string }) {
  const { t } = useT();
  const segs = useMemo(() => diffWords(a, b), [a, b]);
  if (a === b) return <p className="muted" data-testid="studio-redline-empty">{t("st.redlineEmpty")}</p>;
  const { added, removed } = diffStats(segs);
  return (
    <>
      <p className={styles.legend}>
        <ins>{t("st.added")}</ins> <del>{t("st.removed")}</del> · {t("st.diffStats", { added, removed })}
      </p>
      <pre className={styles.docText} data-content data-testid="studio-redline">
        {segs.map((s, i) => s.kind === "same" ? <span key={i}>{s.text}</span>
          : s.kind === "add" ? <ins key={i}>{s.text}</ins> : <del key={i}>{s.text}</del>)}
      </pre>
    </>
  );
}
