"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, errorText, type Finding, type Review, type ReviewDetail, type Source } from "@/lib/api/client";
import { plural, shortTitle, splitQuote } from "@/lib/text";
import type { Selected } from "./SourceViewer";
import styles from "./ReviewPanel.module.css";

const VERDICT: Record<Finding["verdict"], string> = {
  conflict: "Противоречит закону",
  compliant: "Соответствует",
  not_covered: "Нормы в блокноте нет",
  unchecked: "Не проверен",
};

/**
 * Contract review: pick a document, ZanNote checks it clause by clause against the other
 * sources of the notebook. Every verdict links to the article it rests on.
 */
export function ReviewPanel({ notebookId, sources, libraryReady, canEdit, selected, onSelect, reviewId, onReviewChange }: {
  notebookId: string;
  sources: Source[];
  libraryReady: boolean;
  canEdit: boolean;
  selected: Selected | null;
  onSelect: (s: Selected) => void;
  reviewId: string | null;
  onReviewChange: (id: string | null) => void;
}) {
  const ready = useMemo(() => sources.filter((s) => s.status === "ready"), [sources]);
  const [pick, setPick] = useState<string>("");
  const [reviews, setReviews] = useState<Review[]>([]);
  const [current, setCurrent] = useState<ReviewDetail | null>(null);
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const path = { notebook_id: notebookId };

  // default: the most recently added document is usually the contract
  useEffect(() => {
    if (!pick && ready.length > 0) setPick(ready[ready.length - 1]!.id);
  }, [ready, pick]);

  const loadList = useCallback(async () => {
    const { data } = await api.GET("/v1/notebooks/{notebook_id}/reviews", { params: { path, query: { limit: 20 } } });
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

  useEffect(() => {
    void loadList().then((items) => {
      const id = reviewId ?? items[0]?.id;
      if (id) void open(id);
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

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const { data, error } = await api.POST("/v1/notebooks/{notebook_id}/reviews", { params: { path }, body: { source_id: pick } });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setCurrent(data);
    setOnlyConflicts(false);
    onReviewChange(data.id);
    void loadList();
  }

  const findings = current?.findings ?? [];
  const shown = onlyConflicts ? findings.filter((f) => f.verdict === "conflict") : findings;

  return (
    <div className={styles.panel}>
      {canEdit && <StartForm ready={ready} pick={pick} setPick={setPick} busy={busy} enough={libraryReady || ready.length >= 2} onSubmit={start} />}
      <EmptyHint visible={ready.length === 0} />
      {err && <p className="error" role="alert">{err}</p>}
      {current && (
        <section className={styles.report} data-testid="review" data-status={current.status} aria-live="polite">
          <Summary review={current} onlyConflicts={onlyConflicts} setOnlyConflicts={setOnlyConflicts} />
          <ol className={styles.findings}>
            {shown.map((f) => <FindingItem key={f.id} f={f} selected={selected} onSelect={onSelect} />)}
          </ol>
          <p className="muted">Проверка помогает найти риски, но не заменяет юриста.</p>
        </section>
      )}
      {reviews.length > 1 && (
        <History reviews={reviews} currentId={current?.id}
          onOpen={(id) => { void open(id); onReviewChange(id); }} />
      )}
    </div>
  );
}

function EmptyHint({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <p className="muted">
      Добавьте слева свой договор. Законы РК уже в библиотеке ZanNote — каждый пункт договора будет
      сверен с ними.
    </p>
  );
}

function StartForm({ ready, pick, setPick, busy, enough, onSubmit }: {
  ready: Source[]; pick: string; setPick: (v: string) => void; busy: boolean; enough: boolean; onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <form onSubmit={onSubmit} className={styles.start}>
      <div className={styles.pick}>
        <label htmlFor="review-source">Какой документ проверить</label>
        <select id="review-source" value={pick} onChange={(e) => setPick(e.target.value)}
          disabled={ready.length === 0} data-testid="review-source">
          {ready.length === 0 && <option value="">Сначала добавьте договор слева</option>}
          {ready.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
        </select>
      </div>
      <button className="btn" type="submit" disabled={busy || !pick || !enough} data-testid="review-start">
        {busy ? "Запускаем…" : "Проверить договор"}
      </button>
    </form>
  );
}

function Summary({ review, onlyConflicts, setOnlyConflicts }: {
  review: ReviewDetail; onlyConflicts: boolean; setOnlyConflicts: (v: boolean) => void;
}) {
  const running = review.status === "queued" || review.status === "running";
  return (
    <header className={styles.summary}>
      <p className={styles.doc}>{review.source_title}</p>
      {running && <Progress review={review} />}
      {review.status === "failed" && (
        <h2 className={styles.headline}>Не удалось проверить документ: {failReason(review.error)}</h2>
      )}
      {review.status === "done" && (
        <>
          <h2 className={styles.headline} data-testid="review-headline">{headline(review.conflicts)}</h2>
          <p className={styles.counts}>
            {plural(review.clause_total, "пункт проверен", "пункта проверено", "пунктов проверено")}
            {" · "}соответствуют: {review.compliant}
            {" · "}нормы в блокноте нет: {review.not_covered}
            {review.unchecked > 0 && <> · не проверены: {review.unchecked}</>}
          </p>
          {review.truncated && <p className="muted">Документ длинный: проверены первые {review.clause_total} пунктов.</p>}
          {review.conflicts > 0 && (
            <label className={styles.filter}>
              <input type="checkbox" checked={onlyConflicts} onChange={(e) => setOnlyConflicts(e.target.checked)} />
              Показать только нарушения
            </label>
          )}
        </>
      )}
    </header>
  );
}

function Progress({ review }: { review: ReviewDetail }) {
  const pct = review.clause_total ? (100 * review.clause_done) / review.clause_total : 5;
  return (
    <>
      <h2 className={styles.headline}>Проверяем пункты: {review.clause_done} из {review.clause_total || "…"}</h2>
      <div className={styles.progress} role="progressbar" aria-valuemin={0}
        aria-valuemax={review.clause_total || 1} aria-valuenow={review.clause_done}>
        <span style={{ width: `${pct}%` }} />
      </div>
    </>
  );
}

function FindingItem({ f, selected, onSelect }: { f: Finding; selected: Selected | null; onSelect: (s: Selected) => void }) {
  const body = f.clause_text.replace(/^\s*\d+(\.\d+)*\.?\s*/, "");
  return (
    <li className={styles.finding} data-verdict={f.verdict} data-testid="finding">
      <div className={styles.meta}>
        <span className={styles.clauseNo}>{f.path.split(" > ").at(-1)}</span>
        <span className={styles.verdict}>{VERDICT[f.verdict]}</span>
      </div>
      <p className={styles.clause}>
        {splitQuote(body, f.quote).map((s, i) =>
          s.hit ? <mark key={i} className={styles.breach}>{s.text}</mark> : <span key={i}>{s.text}</span>)}
      </p>
      {f.explanation.length > 0 && (
        <p className={styles.why}>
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
    </li>
  );
}

function History({ reviews, currentId, onOpen }: { reviews: Review[]; currentId?: string; onOpen: (id: string) => void }) {
  return (
    <nav className={styles.history} aria-label="Прошлые проверки">
      <h3>Прошлые проверки</h3>
      <ul>
        {reviews.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onOpen(r.id)} aria-current={r.id === currentId}>
              {r.source_title} — {r.status === "done" ? `нарушений: ${r.conflicts}` : "идёт проверка"}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function headline(conflicts: number): string {
  if (conflicts === 0) return "Противоречий с законом не найдено";
  return `${plural(conflicts, "пункт противоречит", "пункта противоречат", "пунктов противоречат")} закону`;
}

function failReason(code: string | null | undefined): string {
  if (code === "no_clauses_found") return "в нём не нашлось пунктов. Проверьте, что это текст договора.";
  if (code === "llm_unavailable") return "модель сейчас недоступна, попробуйте через минуту.";
  return "внутренняя ошибка, попробуйте ещё раз.";
}
