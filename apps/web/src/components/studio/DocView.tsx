"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReviewDetail } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { diffStats, diffWords, type Seg } from "@/lib/redline";
import { cut, hits, quoteRange, sevOf, spans } from "@/lib/studio";
import { findingLabel } from "./NavList";
import { OriginalFile } from "./OriginalFile";
import { SelectionComment } from "./SelectionComment";
import type { Ctx } from "./Studio";
import styles from "./Studio.module.css";

export type View = "original" | "doc" | "side" | "redline" | "findings" | "clean";
export const VIEWS: View[] = ["original", "doc", "side", "redline", "findings", "clean"];
type Draft = { original: string; draft: string };
type Range = { from: number; to: number; tag: "hit" | "quote" };

/**
 * The contract in the middle, as a document: the real uploaded PDF, the text with every
 * reviewed clause drawn by its risk, the draft next to the original, a redline, the findings
 * alone, or the clean final text. Zoom, fit, fullscreen and search work in the text views.
 */
export function DocView({ ctx, draft, view, selectedId, onSelect }: {
  ctx: Ctx; draft: Draft | null; view: View; selectedId: string | null; onSelect: (id: string) => void;
}) {
  const { t } = useT();
  const section = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(100);
  const [fit, setFit] = useState<"width" | "page">("page");
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const found = useMemo(() => (draft && view === "doc" ? hits(draft.original, q) : []), [draft, view, q]);
  useScrollTo(box, view === "doc" ? selectedId : null, "span-id");
  useScrollTo(box, found.length ? `hit-${at % found.length}` : null, "hit");
  const review = ctx.review;
  return (
    <section ref={section} className={styles.center} aria-label={t("st.document")} data-testid="studio-doc" data-view={view}>
      <DocTools section={section} zoom={zoom} setZoom={setZoom} fit={fit} setFit={setFit} q={q}
        setQ={(v) => { setQ(v); setAt(0); }} found={found.length} at={at} setAt={setAt} searchable={view === "doc"} />
      <div className={styles.paper} ref={box} data-fit={fit} style={{ "--zoom": zoom / 100 } as React.CSSProperties}>
        {view === "original" ? <OriginalFile ctx={ctx} />
          : !draft ? <p className="muted">{t("st.loading")}</p>
          : <Body view={view} draft={draft} review={review} selectedId={selectedId} onSelect={onSelect} found={found} />}
        {view === "doc" && <MissingList review={review} selectedId={selectedId} onSelect={onSelect} />}
      </div>
      {view === "doc" && ctx.canEdit && draft && <SelectionComment ctx={ctx} box={box} />}
      <p className={styles.docNote}>{t(view === "original" ? "st.originalFileNote" : "st.originalNote")}</p>
    </section>
  );
}

function Body({ view, draft, review, selectedId, onSelect, found }: {
  view: Exclude<View, "original">; draft: Draft; review: ReviewDetail; selectedId: string | null;
  onSelect: (id: string) => void; found: [number, number][];
}) {
  const { t } = useT();
  if (view === "doc") return <Marked text={draft.original} review={review} selectedId={selectedId} onSelect={onSelect} found={found} />;
  if (view === "redline") return <Redline a={draft.original} b={draft.draft} />;
  if (view === "side") return <Side a={draft.original} b={draft.draft} />;
  if (view === "findings") return <FindingsOnly review={review} selectedId={selectedId} onSelect={onSelect} />;
  return <pre className={styles.docText} data-content data-testid="studio-clean" aria-label={t("st.viewClean")}>{draft.draft}</pre>;
}

/** Scroll the element with `data-<attr>="<id>"` into the middle of the document. */
function useScrollTo(box: React.RefObject<HTMLDivElement | null>, id: string | null, attr: string) {
  useEffect(() => {
    if (!id) return;
    box.current?.querySelector<HTMLElement>(`[data-${attr}="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [box, id, attr]);
}

function ZoomTools({ section, zoom, setZoom, fit, setFit }: {
  section: React.RefObject<HTMLElement | null>; zoom: number; setZoom: (z: number) => void; fit: "width" | "page";
  setFit: (f: "width" | "page") => void;
}) {
  const { t } = useT();
  const full = useFullscreen(section);
  const fitKey = fit === "width" ? "st.fitPage" : "st.fitWidth";
  const fullKey = full.on ? "st.exitFullscreen" : "st.fullscreen";
  return (
    <div className={styles.toolGroup}>
      <button type="button" className={styles.iconBtn} onClick={() => setZoom(Math.max(70, zoom - 10))} aria-label={t("st.zoomOut")} title={t("st.zoomOut")} data-testid="doc-zoom-out">−</button>
      <span className={styles.zoomN} aria-live="polite" data-testid="doc-zoom">{zoom}%</span>
      <button type="button" className={styles.iconBtn} onClick={() => setZoom(Math.min(180, zoom + 10))} aria-label={t("st.zoomIn")} title={t("st.zoomIn")} data-testid="doc-zoom-in">+</button>
      <button type="button" className={styles.iconBtn} aria-pressed={fit === "width"} onClick={() => setFit(fit === "width" ? "page" : "width")}
        title={t(fitKey)} data-testid="doc-fit">{t(fitKey)}</button>
      <button type="button" className={styles.iconBtn} onClick={full.toggle} aria-pressed={full.on} data-testid="doc-full" title={t(fullKey)}>
        <span aria-hidden>{full.on ? "⤡" : "⤢"}</span><span className="sr-only">{t(fullKey)}</span>
      </button>
    </div>
  );
}

function SearchTools({ q, setQ, found, at, setAt }: {
  q: string; setQ: (q: string) => void; found: number; at: number; setAt: (n: number) => void;
}) {
  const { t } = useT();
  const next = (d: 1 | -1) => { if (found) setAt((at + d + found) % found); };
  return (
    <div className={styles.toolGroup} role="search">
      <input type="search" className={styles.docSearch} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("st.docSearch")}
        aria-label={t("st.docSearch")} data-testid="doc-search"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); next(e.shiftKey ? -1 : 1); } }} />
      {q.trim().length > 1 && (
        <span className={styles.zoomN} data-testid="doc-hits" aria-live="polite">
          {found ? t("st.hitsOf", { i: (at % found) + 1, n: found }) : t("st.noHits")}
        </span>
      )}
      <button type="button" className={styles.iconBtn} onClick={() => next(-1)} disabled={!found} aria-label={t("st.prev")} title={t("st.prev")}>↑</button>
      <button type="button" className={styles.iconBtn} onClick={() => next(1)} disabled={!found} aria-label={t("st.next")} title={t("st.next")} data-testid="doc-hit-next">↓</button>
    </div>
  );
}

function DocTools(p: {
  section: React.RefObject<HTMLElement | null>; zoom: number; setZoom: (z: number) => void; fit: "width" | "page";
  setFit: (f: "width" | "page") => void; q: string; setQ: (q: string) => void; found: number; at: number;
  setAt: (n: number) => void; searchable: boolean;
}) {
  const { t } = useT();
  return (
    <div className={styles.docTools} data-print="hide" role="toolbar" aria-label={t("st.docTools")}>
      <ZoomTools section={p.section} zoom={p.zoom} setZoom={p.setZoom} fit={p.fit} setFit={p.setFit} />
      {p.searchable && <SearchTools q={p.q} setQ={p.setQ} found={p.found} at={p.at} setAt={p.setAt} />}
    </div>
  );
}

function useFullscreen(el: React.RefObject<HTMLElement | null>) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const sync = () => setOn(document.fullscreenElement === el.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [el]);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.current?.requestFullscreen?.();
  };
  return { on, toggle };
}

function MissingList({ review, selectedId, onSelect }: { review: ReviewDetail; selectedId: string | null; onSelect: (id: string) => void }) {
  const { t } = useT();
  const missing = review.findings.filter((f) => f.kind === "missing");
  if (missing.length === 0) return null;
  return (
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
  );
}

/** A piece of the document with search hits and the quoted wording marked. */
function Plain({ text, start, ranges, hitIndex }: { text: string; start: number; ranges: Range[]; hitIndex: Map<number, number> }) {
  if (ranges.length === 0) return <>{text}</>;
  return (
    <>
      {cut(text, start, ranges).map((p) => p.tag === "hit"
        ? <mark key={p.start} className={styles.hit} data-hit={`hit-${hitIndex.get(p.start) ?? -1}`}>{p.text}</mark>
        : p.tag === "quote" ? <span key={p.start} className={styles.quoteMark} data-testid="studio-quote-mark">{p.text}</span>
        : <span key={p.start}>{p.text}</span>)}
    </>
  );
}

function Marked({ text, review, selectedId, onSelect, found }: {
  text: string; review: ReviewDetail; selectedId: string | null; onSelect: (id: string) => void; found: [number, number][];
}) {
  const { t } = useT();
  const parts = useMemo(() => spans(text, review.findings), [text, review.findings]);
  const hitRanges = useMemo(() => found.map(([from, to]): Range => ({ from, to, tag: "hit" })), [found]);
  const hitIndex = useMemo(() => new Map(found.map(([from], i) => [from, i])), [found]);
  const selected = review.findings.find((f) => f.id === selectedId);
  const quote = selected ? quoteRange(selected) : null;
  return (
    <pre className={styles.docText} data-content data-doc-text>
      {parts.map((p) => {
        if (!p.finding) {
          return <span key={p.start} data-at={p.start}><Plain text={p.text} start={p.start} ranges={hitRanges} hitIndex={hitIndex} /></span>;
        }
        const f = review.findings.find((x) => x.id === p.finding!.id)!;
        const sev = sevOf(f);
        // the problematic sentence itself is drawn stronger than its clause (when the model quoted it)
        const ranges: Range[] = f.id === selectedId && quote ? [...hitRanges, { ...quote, tag: "quote" }] : hitRanges;
        return (
          <mark key={p.start} className={styles.clauseMark} data-sev={sev} data-decision={f.decision} data-at={p.start}
            data-span-id={f.id} aria-current={f.id === selectedId || undefined} tabIndex={0} role="button"
            aria-label={`${findingLabel(f, t)} — ${t(`st.sev.${sev}` as Key)}`}
            onClick={() => { if (!window.getSelection()?.toString()) onSelect(f.id); }}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(f.id); } }}>
            <Plain text={p.text} start={p.start} ranges={ranges} hitIndex={hitIndex} />
          </mark>
        );
      })}
    </pre>
  );
}

function Segs({ segs, only }: { segs: Seg[]; only?: "add" | "del" }) {
  return (
    <>
      {segs.map((s, i) => {
        if (s.kind === "same") return <span key={i}>{s.text}</span>;
        if (s.kind === "add") return only === "del" ? null : <ins key={i}>{s.text}</ins>;
        return only === "add" ? null : <del key={i}>{s.text}</del>;
      })}
    </>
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
      <pre className={styles.docText} data-content data-testid="studio-redline"><Segs segs={segs} /></pre>
    </>
  );
}

/** The original and the working draft side by side, scrolled together. */
function Side({ a, b }: { a: string; b: string }) {
  const { t } = useT();
  const segs = useMemo(() => diffWords(a, b), [a, b]);
  const left = useRef<HTMLPreElement>(null);
  const right = useRef<HTMLPreElement>(null);
  const busy = useRef(false);
  const sync = (from: HTMLPreElement | null, to: HTMLPreElement | null) => {
    if (!from || !to || busy.current) return;
    busy.current = true;
    const ratio = from.scrollTop / Math.max(1, from.scrollHeight - from.clientHeight);
    to.scrollTop = ratio * (to.scrollHeight - to.clientHeight);
    requestAnimationFrame(() => { busy.current = false; });
  };
  return (
    <div className={styles.side} data-testid="studio-side">
      <div>
        <h3 className={styles.sideHead}>{t("st.sideOriginal")}</h3>
        <pre ref={left} className={`${styles.docText} ${styles.sidePane}`} data-content onScroll={() => sync(left.current, right.current)}>
          <Segs segs={segs} only="del" />
        </pre>
      </div>
      <div>
        <h3 className={styles.sideHead}>{t("st.sideDraft")}</h3>
        <pre ref={right} className={`${styles.docText} ${styles.sidePane}`} data-content onScroll={() => sync(right.current, left.current)}>
          <Segs segs={segs} only="add" />
        </pre>
      </div>
    </div>
  );
}

/** Only the clauses that need attention, as a compact document of their own. */
function FindingsOnly({ review, selectedId, onSelect }: { review: ReviewDetail; selectedId: string | null; onSelect: (id: string) => void }) {
  const { t } = useT();
  const items = review.findings.filter((f) => ["critical", "high", "medium", "low"].includes(sevOf(f)) || f.kind === "missing");
  if (items.length === 0) return <p className="muted">{t("st.none")}</p>;
  return (
    <ol className={styles.onlyList} data-testid="studio-findings-only">
      {items.map((f) => (
        <li key={f.id}>
          <button type="button" className={styles.onlyItem} data-sev={sevOf(f)} aria-current={f.id === selectedId || undefined} onClick={() => onSelect(f.id)}>
            <span className={styles.navTop}>
              <strong data-content={f.kind === "missing" ? undefined : true}>{findingLabel(f, t)}</strong>
              <span className={styles.sevTag} data-sev={sevOf(f)}>{t(`st.sev.${sevOf(f)}` as Key)}</span>
            </span>
            <span className={styles.docTextSm} data-content>{f.kind === "missing" ? t("st.missingWhy") : f.clause_text}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
