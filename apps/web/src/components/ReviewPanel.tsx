"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, errorText, type Review, type ReviewDetail, type Source } from "@/lib/api/client";
import { isLawSource, lawUri } from "@/lib/law";
import { studioHref } from "@/lib/dashboard";
import { useT } from "@/lib/i18n/client";
import type { Key, T } from "@/lib/i18n/core";
import { ErrorLine } from "./ErrorLine";
import { Loading, Skeleton } from "./Skeleton";
import styles from "./ReviewPanel.module.css";
import { fmtDate } from "@/lib/i18n/format";

type Law = { slug: string; title: string; url: string; ready: boolean };

/**
 * Start a contract review and follow it; the results live in one place, the contract studio
 * (#364). A review started here opens the studio by itself when it finishes, and every earlier
 * review of the notebook is a link into the studio, so there is no second report to keep in sync.
 */
export function ReviewPanel({ notebookId, sources, canEdit, reviewId, onReviewChange, onSourcesChanged, prefer }: {
  notebookId: string;
  sources: Source[];
  canEdit: boolean;
  reviewId: string | null;
  onReviewChange: (id: string | null) => void;
  onSourcesChanged: () => Promise<unknown>;
  /** «Проверить как договор» from a document's «⋯» menu: preselect it (`n` makes a repeat click count). */
  prefer?: { id: string; n: number } | null;
}) {
  const router = useRouter();
  const ready = useMemo(() => sources.filter((s) => s.status === "ready"), [sources]);
  // The contract is the document the user added themselves. Library laws are added with one
  // click, so "the most recent document" must skip them, or a law becomes the default target.
  const contractCandidates = useMemo(() => ready.filter((s) => !isLawSource(s)), [ready]);
  const [pick, setPick] = useState<string>("");
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [current, setCurrent] = useState<ReviewDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [opts, setOpts] = useState<StartOptions>(DEFAULT_OPTIONS);
  // the review started in this visit: when it finishes, the studio opens by itself
  const started = useRef<string | null>(null);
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

  // a review still running when the tab opens (or named in the link) is followed live here
  useEffect(() => {
    void loadList().then(async (items) => {
      const run = items.find((r) => r.id === reviewId && isRunning(r)) ?? items.find(isRunning);
      if (run) { started.current = run.id; await open(run.id); }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadList]);

  useEffect(() => {
    if (!current) return;
    if (current.status === "done" && started.current === current.id) {
      router.push(studioHref(notebookId, current.id));
      return;
    }
    if (!isRunning(current)) return;
    const h = setTimeout(() => { void open(current.id).then(() => loadList()); }, 1200);
    return () => clearTimeout(h);
  }, [current, open, loadList, router, notebookId]);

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
    started.current = data.id;
    setCurrent(data);
    onReviewChange(data.id);
    void loadList();
  }

  return (
    <div className={styles.panel}>
      {canEdit && <StartForm ready={ready} pick={pick} setPick={choose} busy={busy} running={isRunning(current)} onSubmit={start}
        opts={opts} setOpts={setOpts} />}
      {reviews === null && <ListSkeleton />}
      {ready.length < 2 && (
        <NeedLaws notebookId={notebookId} sources={sources} canEdit={canEdit} onAdded={onSourcesChanged}
          hasContract={contractCandidates.length > 0} />
      )}
      <ErrorLine text={err} />
      {current && current.status !== "done" && <Live review={current} />}
      {current?.status === "done" && started.current === current.id && <Opening />}
      <ReviewList notebookId={notebookId} reviews={reviews ?? []} highlight={reviewId} />
    </div>
  );
}

/** The live state of the review being checked: the real stage, or why it stopped. */
function Live({ review }: { review: ReviewDetail }) {
  const { t } = useT();
  return (
    <section className={styles.report} data-testid="review" data-status={review.status} aria-live="polite">
      <p className={styles.doc} data-content>{review.source_title}</p>
      {review.status === "failed"
        ? <h2 className={styles.headline}>{t("rv.failedHead", { reason: failReason(review.error, t) })}</h2>
        : <Progress review={review} />}
    </section>
  );
}

function Opening() {
  const { t } = useT();
  return (
    <section className={styles.report} data-testid="review" data-status="done" aria-live="polite">
      <h2 className={styles.headline} data-testid="review-opening">{t("rs.opening")}</h2>
      <span className="indeterminate" role="progressbar" aria-label={t("rs.opening")} />
    </section>
  );
}

/** Every review of this notebook, each opening the studio; the counters are the server's `stats`. */
function ReviewList({ notebookId, reviews, highlight }: { notebookId: string; reviews: Review[]; highlight: string | null }) {
  const { t, tag } = useT();
  if (reviews.length === 0) return null;
  return (
    <section className={styles.history} aria-label={t("rs.reviews")} data-testid="review-list">
      <h3>{t("rs.reviews")}</h3>
      <p className="muted">{t("rs.studioNote")}</p>
      <ul className={styles.cards}>
        {reviews.map((r) => (
          <li key={r.id} className={styles.card} data-testid="review-card" data-status={r.status}
            data-current={r.id === highlight || undefined}>
            <div className={styles.cardHead}>
              <span className={styles.doc} data-content>{r.title ?? r.source_title}</span>
              <span className="muted">{fmtDate(tag, r.created_at)}</span>
            </div>
            <p className={styles.counts} data-testid="review-summary">{cardLine(r, t)}</p>
            {r.status === "done" && (
              <Link href={studioHref(notebookId, r.id)} className="btn" data-testid="open-studio">{t("st.openStudio")}</Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function cardLine(r: Review, t: T): string {
  if (r.status === "failed") return t("rs.failed");
  if (r.status !== "done") return t("rs.running");
  const st = r.stats;
  return t("rs.summary", {
    clauses: st.clauses, issues: st.issues, conflict: st.clauses_conflict, missing: st.missing, decided: st.issues_decided,
  });
}

function ListSkeleton() {
  const { t } = useT();
  return (
    <Loading label={t("rv.loadingLast")} style={{ display: "grid", gap: 12 }}>
      <Skeleton w="40%" h={14} />
      <Skeleton w="100%" h={64} />
    </Loading>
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

function isRunning(r: { status: string } | null | undefined): boolean {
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

function startLabel(busy: boolean, running: boolean, t: T): string {
  if (busy) return t("rv.starting");
  return running ? t("rv.running") : t("rv.start");
}

function failReason(code: string | null | undefined, t: T): string {
  if (code === "no_clauses_found") return t("rv.failNoClauses");
  if (code === "llm_unavailable") return t("rv.failLlm");
  if (code === "timed_out") return t("rv.failTimeout");
  return t("rv.failOther");
}
