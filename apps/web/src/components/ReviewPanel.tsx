"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, errorText, type Finding, type Review, type ReviewDetail, type Source } from "@/lib/api/client";

type Law = { slug: string; title: string; url: string; ready: boolean };
import { shortTitle, splitQuote } from "@/lib/text";
import { isLawSource, lawUri } from "@/lib/law";
import { applyFilters, checkedCount, type Filters, NO_FILTERS, readFilters, reviewHeadline, writeFilters } from "@/lib/findings";
import { DECISION_KEY, FindingDecision, FindingFilters } from "./FindingControls";
import { useT } from "@/lib/i18n/client";
import type { Key, T, TN } from "@/lib/i18n/core";
import type { Selected } from "./SourceViewer";
import { copyText } from "@/lib/toast";
import { ErrorLine } from "./ErrorLine";
import { Loading, Skeleton, SkeletonText } from "./Skeleton";
import styles from "./ReviewPanel.module.css";
import ui from "./ui.module.css";

const VERDICT: Record<Finding["verdict"], Key> = {
  conflict: "rv.conflict",
  compliant: "rv.compliant",
  not_covered: "rv.notCovered",
  unchecked: "rv.unchecked",
};

/**
 * Contract review: pick a document, ZanNote checks it clause by clause against the other
 * sources of the notebook. Every verdict links to the article it rests on.
 */
export function ReviewPanel({ notebookId, sources, canEdit, selected, onSelect, reviewId, onReviewChange, onSourcesChanged, prefer }: {
  notebookId: string;
  sources: Source[];
  canEdit: boolean;
  selected: Selected | null;
  onSelect: (s: Selected) => void;
  reviewId: string | null;
  onReviewChange: (id: string | null) => void;
  onSourcesChanged: () => Promise<unknown>;
  /** «Проверить как договор» from a document's «⋯» menu: preselect it (`n` makes a repeat click count). */
  prefer?: { id: string; n: number } | null;
}) {
  const ready = useMemo(() => sources.filter((s) => s.status === "ready"), [sources]);
  // The contract is the document the user added themselves. Library laws are added with one
  // click, so "the most recent document" must skip them, or a law becomes the default target.
  const contractCandidates = useMemo(() => ready.filter((s) => !isLawSource(s)), [ready]);
  const [pick, setPick] = useState<string>("");
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [current, setCurrent] = useState<ReviewDetail | null>(null);
  // filters live in the URL (?show=…&status=…), so a reload or «Назад» keeps them (#273)
  const [filters, setFiltersState] = useState<Filters>(NO_FILTERS);
  useEffect(() => { setFiltersState(readFilters(window.location.search)); }, []);
  const setFilters = useCallback((f: Filters) => {
    setFiltersState(f);
    window.history.replaceState(null, "", `${window.location.pathname}${writeFilters(window.location.search, f)}`);
  }, []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [opts, setOpts] = useState<StartOptions>(DEFAULT_OPTIONS);
  const path = { notebook_id: notebookId };

  const [touched, setTouched] = useState(false);
  // default: the most recently added document is usually the contract — follow new uploads
  // until the user picks a document themselves
  useEffect(() => {
    if (touched) return;
    const pool = contractCandidates.length > 0 ? contractCandidates : ready;
    if (pool.length > 0) setPick(pool[pool.length - 1]!.id);
  }, [ready, contractCandidates, touched]);
  const choose = useCallback((id: string) => { setTouched(true); setPick(id); }, []);
  useEffect(() => {
    if (!prefer || !ready.some((s) => s.id === prefer.id)) return;
    choose(prefer.id);
    const el = document.getElementById("review-source");
    el?.scrollIntoView({ block: "nearest" });
    el?.focus();
  }, [prefer, ready, choose]);

  const loadList = useCallback(async () => {
    const { data } = await api.GET("/v1/notebooks/{notebook_id}/reviews", { params: { path, query: { limit: 20 } } })
      .catch(() => ({ data: undefined }));
    setReviews(data?.items ?? []);
    return data?.items ?? [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notebookId]);

  const open = useCallback(async (id: string) => {
    const { data } = await api.GET("/v1/notebooks/{notebook_id}/reviews/{review_id}", {
      params: { path: { notebook_id: notebookId, review_id: id } },
    });
    if (data) setCurrent(data);
  }, [notebookId]);

  const [opening, setOpening] = useState(true);
  useEffect(() => {
    void loadList().then(async (items) => {
      const id = reviewId ?? items[0]?.id;
      if (id) await open(id);
      setOpening(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadList]);

  // live progress while the worker checks clauses
  useEffect(() => {
    if (!current || (current.status !== "queued" && current.status !== "running")) return;
    const t = setTimeout(() => {
      void open(current.id).then(() => loadList());
    }, 1200);
    return () => clearTimeout(t);
  }, [current, open, loadList]);
  // a link from the home page (#290) names one finding: scroll to it once the report is drawn
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("finding");
    if (!current || current.status !== "done" || !id) return;
    const el = document.querySelector<HTMLElement>(`[data-finding-id="${CSS.escape(id)}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.dataset.found = "true";
  }, [current]);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const { data, error } = await api.POST("/v1/notebooks/{notebook_id}/reviews", { params: { path }, body: {
      source_id: pick, mode: opts.mode, perspective: opts.perspective,
      focus: opts.mode === "custom" && opts.focus.trim() ? opts.focus.trim() : null,
    } });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setCurrent(data);
    setFiltersState(NO_FILTERS);
    onReviewChange(data.id);
    void loadList();
  }

  return (
    <div className={styles.panel}>
      {canEdit && <StartForm ready={ready} pick={pick} setPick={choose} busy={busy} running={isRunning(current)} onSubmit={start}
        opts={opts} setOpts={setOpts} />}
      {opening && <ReportSkeleton />}
      {ready.length < 2 && (
        <NeedLaws notebookId={notebookId} sources={sources} canEdit={canEdit} onAdded={onSourcesChanged}
          hasContract={contractCandidates.length > 0} />
      )}
      <ErrorLine text={err} />
      {current && (
        <Report review={current} filters={filters} setFilters={setFilters} selected={selected} onSelect={onSelect}
          notebookId={notebookId} canEdit={canEdit} onSaved={setCurrent} />
      )}
      <History reviews={reviews ?? []} currentId={current?.id}
        onOpen={(id) => { void open(id); onReviewChange(id); }} />
    </div>
  );
}

/** The report: summary, export, filters, the findings with the user's decisions (#273). */
function Report({ review, filters, setFilters, selected, onSelect, notebookId, canEdit, onSaved }: {
  review: ReviewDetail; filters: Filters; setFilters: (f: Filters) => void;
  selected: Selected | null; onSelect: (s: Selected) => void;
  notebookId: string; canEdit: boolean; onSaved: (r: ReviewDetail) => void;
}) {
  const { t, tag } = useT();
  const findings = review.findings;
  const shown = applyFilters(findings, filters);
  const filterable = review.status === "done" && findings.length > 0;
  return (
    <section className={styles.report} data-testid="review" data-status={review.status} aria-live="polite" data-print="report">
      <p className="print-only">{t("rv.printHead", { date: new Date().toLocaleDateString(tag) })}</p>
      <Summary review={review} />
      <ReportActions review={review} notebookId={notebookId} />
      {filterable && <FindingFilters findings={findings} filters={filters} onChange={setFilters} />}
      <ol className={styles.findings}>
        {shown.map((f) => (
          <FindingItem key={f.id} f={f} selected={selected} onSelect={onSelect}>
            <FindingDecision f={f} path={{ notebook_id: notebookId, review_id: review.id }} canEdit={canEdit} onSaved={onSaved} />
          </FindingItem>
        ))}
      </ol>
      {filterable && shown.length === 0 && (
        <p className={styles.noMatch} data-testid="findings-none">
          {t("rv.noMatch")}{" "}
          <button type="button" className={ui.linkBtn} onClick={() => setFilters(NO_FILTERS)}>{t("rv.showAll")}</button>
        </p>
      )}
      <p className="muted">{t("rv.disclaimer")}</p>
    </section>
  );
}

/**
 * A review needs at least one law next to the contract. The library holds the core laws, so
 * the user adds them with one click instead of looking for a link (#242).
 */
function NeedLaws({ notebookId, sources, canEdit, onAdded, hasContract }: {
  notebookId: string; sources: Source[]; canEdit: boolean; onAdded: () => Promise<unknown>; hasContract: boolean;
}) {
  const { t } = useT();
  const [laws, setLaws] = useState<Law[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void api.GET("/v1/library").then(({ data }) => { if (live) setLaws(data?.items ?? []); });
    return () => { live = false; };
  }, []);

  async function addLaws() {
    if (!laws) return;
    setBusy(true);
    setErr(null);
    const have = new Set(sources.map((s) => s.uri));
    for (const law of laws.filter((l) => l.ready && !have.has(lawUri(l)))) {
      const { error } = await api.POST("/v1/notebooks/{notebook_id}/sources/library", {
        params: { path: { notebook_id: notebookId } }, body: { slug: law.slug },
      });
      if (error && errorText(error) !== "source_already_in_notebook") setErr(errorText(error));
    }
    await onAdded();
    setBusy(false);
  }

  const readyLaws = laws?.filter((l) => l.ready) ?? [];
  const missing = readyLaws.filter((l) => !sources.some((s) => s.uri === lawUri(l)));
  return (
    <div className={styles.needLaws} data-testid="review-need-laws">
      {!hasContract ? (
        <p className="muted">{t("rv.needContract")}</p>
      ) : laws === null ? (
        <p className="muted">{t("rv.checkingLibrary")}</p>
      ) : readyLaws.length === 0 ? (
        <p className="muted" data-testid="review-library-preparing">
          {t("rv.libraryPreparing")}
        </p>
      ) : (
        <>
          <p className="muted">{t("rv.howItWorks")}</p>
          {canEdit && missing.length > 0 && (
            <button className="btn" type="button" onClick={addLaws} disabled={busy}
              aria-busy={busy} data-testid="review-add-library">
              {busy ? t("rv.adding") : t("rv.addLaws", { n: missing.length })}
            </button>
          )}
        </>
      )}
      <ErrorLine text={err} />
    </div>
  );
}

function isRunning(r: ReviewDetail | null): boolean {
  return r?.status === "queued" || r?.status === "running";
}

type Mode = "quick" | "comprehensive" | "compliance" | "negotiation" | "custom";
type Perspective = "neutral" | "employee" | "employer" | "customer" | "provider" | "tenant" | "landlord" | "buyer" | "seller";
type StartOptions = { mode: Mode; perspective: Perspective; focus: string };
const DEFAULT_OPTIONS: StartOptions = { mode: "comprehensive", perspective: "neutral", focus: "" };
const MODES: Mode[] = ["comprehensive", "quick", "compliance", "negotiation", "custom"];
const PERSPECTIVES: Perspective[] = ["neutral", "employee", "employer", "customer", "provider", "tenant", "landlord", "buyer", "seller"];

/** How to check (#346): the mode changes what the backend does, the side changes the prompt. */
function StartOptionsFields({ opts, setOpts }: { opts: StartOptions; setOpts: (o: StartOptions) => void }) {
  const { t } = useT();
  return (
    <details className={styles.options} data-testid="review-options">
      <summary>{t("st.modeLabel")}: {t(`st.mode.${opts.mode}` as Key)}{opts.perspective !== "neutral" && <> · {t(`st.persp.${opts.perspective}` as Key)}</>}</summary>
      <div className={styles.optionGrid}>
        <label>
          {t("st.modeLabel")}
          <select value={opts.mode} onChange={(e) => setOpts({ ...opts, mode: e.target.value as Mode })} data-testid="review-mode">
            {MODES.map((m) => <option key={m} value={m}>{t(`st.mode.${m}` as Key)}</option>)}
          </select>
        </label>
        <label>
          {t("st.perspLabel")}
          <select value={opts.perspective} onChange={(e) => setOpts({ ...opts, perspective: e.target.value as Perspective })}
            data-testid="review-perspective">
            {PERSPECTIVES.map((p) => <option key={p} value={p}>{t(`st.persp.${p}` as Key)}</option>)}
          </select>
        </label>
      </div>
      <p className="muted">{t(`st.modeHint.${opts.mode}` as Key)}</p>
      {opts.mode === "custom" && (
        <label className={styles.focus}>
          {t("st.focusLabel")}
          <textarea value={opts.focus} maxLength={500} rows={2} placeholder={t("st.focusPh")}
            onChange={(e) => setOpts({ ...opts, focus: e.target.value })} data-testid="review-focus" />
        </label>
      )}
    </details>
  );
}

function StartForm({ ready, pick, setPick, busy, running, onSubmit, opts, setOpts }: {
  ready: Source[]; pick: string; setPick: (v: string) => void; busy: boolean; running: boolean;
  onSubmit: (e: React.FormEvent) => void; opts: StartOptions; setOpts: (o: StartOptions) => void;
}) {
  const { t } = useT();
  return (
    <form onSubmit={onSubmit} className={styles.start}>
      <div className={styles.pick}>
        <label htmlFor="review-source">{t("rv.which")}</label>
        <select id="review-source" value={pick} onChange={(e) => setPick(e.target.value)}
          disabled={ready.length === 0} data-testid="review-source">
          {ready.length === 0 && <option value="">{t("rv.addFirst")}</option>}
          {ready.map((s) => <option key={s.id} value={s.id} data-content>{s.title}</option>)}
        </select>
      </div>
      <button className="btn" type="submit" disabled={busy || running || !pick || ready.length < 2} aria-busy={busy || running}
        data-testid="review-start">
        {startLabel(busy, running, t)}
      </button>
      <StartOptionsFields opts={opts} setOpts={setOpts} />
    </form>
  );
}

function Summary({ review }: { review: ReviewDetail }) {
  const { t, tn } = useT();
  const running = review.status === "queued" || review.status === "running";
  return (
    <header className={styles.summary}>
      <p className={styles.doc} data-content>{review.source_title}</p>
      {running && <Progress review={review} />}
      {review.status === "failed" && (
        <h2 className={styles.headline}>{t("rv.failedHead", { reason: failReason(review.error, t) })}</h2>
      )}
      {review.status === "done" && (
        <>
          <h2 className={styles.headline} data-testid="review-headline">{reviewHeadline(review, t, tn)}</h2>
          <p className={styles.counts}>
            {checkedCount(review, t, tn)}
            {" · "}{t("rv.compliantN", { n: review.compliant })}
            {" · "}{t("rv.notCoveredN", { n: review.not_covered })}
            {review.unchecked > 0 && <> · {t("rv.uncheckedN", { n: review.unchecked })}</>}
          </p>
          {review.truncated && <p className="muted">{t("rv.truncated", { n: review.clause_total })}</p>}
        </>
      )}
    </header>
  );
}

/**
 * Three honest phases: waiting for a worker, splitting the contract into clauses (count not known
 * yet, so the bar has no end), then clause by clause with a real count.
 */
function Progress({ review }: { review: ReviewDetail }) {
  const { t } = useT();
  const total = review.clause_total;
  const counting = review.status === "running" && total > 0;
  const title = review.status === "queued"
    ? t("rv.queued")
    : counting ? t("rv.counting", { done: review.clause_done, total }) : t("rv.splitting");
  return (
    <>
      <h2 className={styles.headline} data-testid="review-progress">{title}</h2>
      {counting ? (
        <div className={styles.progress} role="progressbar" aria-label={t("rv.checkedBar")} aria-valuemin={0}
          aria-valuemax={total} aria-valuenow={review.clause_done}>
          <span style={{ width: `${Math.max(3, (100 * review.clause_done) / total)}%` }} />
        </div>
      ) : (
        <span className="indeterminate" role="progressbar" aria-label={title} />
      )}
      <p className={styles.counts}>
        {t("rv.progressNote")}
      </p>
    </>
  );
}

function ReportSkeleton() {
  const { t } = useT();
  return (
    <Loading label={t("rv.loadingLast")} style={{ display: "grid", gap: 14 }}>
      <Skeleton w="40%" h={14} />
      <Skeleton w="75%" h={26} />
      <Skeleton w="55%" h={14} />
      <div style={{ display: "grid", gap: 22, marginTop: 10 }}>
        {[0, 1].map((i) => (
          <div key={i} style={{ display: "grid", gap: 10, paddingLeft: 14, borderLeft: "3px solid var(--line)" }}>
            <Skeleton w={150} h={16} />
            <SkeletonText lines={2} />
          </div>
        ))}
      </div>
    </Loading>
  );
}

function FindingItem({ f, selected, onSelect, children }: {
  f: Finding; selected: Selected | null; onSelect: (s: Selected) => void; children?: React.ReactNode;
}) {
  const { t } = useT();
  const body = f.clause_text.replace(/^\s*\d+(\.\d+)*\.?\s*/, "");
  return (
    <li className={styles.finding} data-verdict={f.verdict} data-decision={f.decision} data-finding-id={f.id} data-testid="finding">
      <div className={styles.meta}>
        {f.kind === "missing"
          ? <span className={styles.clauseNo}>{t(`st.topic.${f.path}` as Key)}</span>
          : <span className={styles.clauseNo} data-content>{f.path.split(" > ").at(-1)}</span>}
        <span className={styles.verdict}>{t(VERDICT[f.verdict])}</span>
      </div>
      {f.kind === "missing" && <p className={styles.clause}>{t("st.missingWhy")}</p>}
      <p className={styles.clause} data-content hidden={f.kind === "missing"}>
        {splitQuote(body, f.quote).map((s, i) =>
          s.hit ? <mark key={i} className={styles.breach}>{s.text}</mark> : <span key={i}>{s.text}</span>)}
      </p>
      {f.explanation.length > 0 && (
        <p className={styles.why} data-content>
          {f.explanation.map((s, i) => (
            <span key={i}>
              {s.text}
              {s.citations.map((c) => (
                <button key={c.chunk_id} type="button" className="cite" data-testid="review-cite"
                  aria-pressed={selected?.citation.chunk_id === c.chunk_id && selected.claim === s.text}
                  onClick={() => onSelect({ citation: c, claim: s.text })} title={c.snippet}>
                  {shortTitle(c.source_title)}, {c.path.split(" > ").slice(-2).join(", ")}
                </button>
              ))}{" "}
            </span>
          ))}
        </p>
      )}
      {f.suggestion && <Suggestion text={f.suggestion} clause={f.path.split(" > ").at(-1) ?? ""} />}
      {children}
    </li>
  );
}

/** A compliant rewrite of a conflicting clause, ready to paste into the contract (#263). */
function Suggestion({ text, clause }: { text: string; clause: string }) {
  const { t } = useT();
  return (
    <div className={styles.suggestion} data-testid="review-suggestion">
      <div className={styles.suggestionHead}>
        <span className={styles.suggestionLabel}>{t("rv.rewrite")}</span>
        <button type="button" className="btn btn-quiet" data-print="hide" data-testid="review-suggestion-copy"
          aria-label={t("rv.copyRewrite", { clause })}
          onClick={() => void copyText(text, t("rv.rewriteCopied"))}>
          {t("ans.copy")}
        </button>
      </div>
      <p className={styles.suggestionText} data-content>{text}</p>
      <p className={styles.suggestionNote}>{t("rv.rewriteNote")}</p>
    </div>
  );
}

function History({ reviews, currentId, onOpen }: { reviews: Review[]; currentId?: string; onOpen: (id: string) => void }) {
  const { t } = useT();
  if (reviews.length < 2) return null;
  return (
    <nav className={styles.history} aria-label={t("rv.history")}>
      <h3>{t("rv.history")}</h3>
      <ul>
        {reviews.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onOpen(r.id)} aria-current={r.id === currentId}>
              {r.source_title} — {historyStatus(r, t)}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function startLabel(busy: boolean, running: boolean, t: T): string {
  if (busy) return t("rv.starting");
  return running ? t("rv.running") : t("rv.start");
}

function historyStatus(r: Review, t: T): string {
  if (r.status === "done") return t("rv.histConflicts", { n: r.conflicts });
  if (r.status === "failed") return t("rv.histFailed");
  return t("rv.histRunning");
}

function failReason(code: string | null | undefined, t: T): string {
  if (code === "no_clauses_found") return t("rv.failNoClauses");
  if (code === "llm_unavailable") return t("rv.failLlm");
  if (code === "timed_out") return t("rv.failTimeout");
  return t("rv.failOther");
}

/** Save the finished report as PDF (browser print dialog) or copy it as plain text. */
function ReportActions({ review, notebookId }: { review: ReviewDetail; notebookId: string }) {
  const { t, tn } = useT();
  if (review.status !== "done") return null;
  return (
    <div className={styles.reportActions} data-print="hide">
      <Link href={`/app/n/${notebookId}/review/${review.id}`} className="btn" data-testid="open-studio">
        {t("st.openStudio")}
      </Link>
      <button type="button" className="btn btn-quiet" onClick={() => window.print()} data-testid="report-pdf">
        {t("rv.pdf")}
      </button>
      <button type="button" className="btn btn-quiet" onClick={() => void copyText(reviewToText(review, t, tn), t("rv.copied"))}
        data-testid="report-copy">
        {t("rv.copyText")}
      </button>
    </div>
  );
}

function reviewToText(r: ReviewDetail, t: T, tn: TN): string {
  const items = r.findings.map((f) => {
    const why = f.explanation.map((s) => s.text + (s.citations.length ? ` [${s.citations.map((c) => `${c.source_title}, ${c.path}`).join("; ")}]` : "")).join(" ");
    const fix = f.suggestion ? `\n  ${t("rv.txtRewrite")}: «${f.suggestion}»` : "";
    const mine = f.decision !== "open" ? `\n  ${t("rv.txtDecision")}: ${t(DECISION_KEY[f.decision])}` : "";
    const note = f.note ? `\n  ${t("rv.txtNote")}: ${f.note}` : "";
    return `${f.path}: ${t(VERDICT[f.verdict])}\n  «${f.clause_text.trim()}»${why ? `\n  ${why}` : ""}${fix}${mine}${note}`;
  });
  return [`${t("rv.txtReview")}: ${r.source_title}`, reviewHeadline(r, t, tn), "", ...items, "", `— ${t("ans.textFooter")}`].join("\n");
}
