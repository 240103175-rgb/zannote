"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, errorText, type Finding, type Review, type ReviewDetail, type Source } from "@/lib/api/client";

type Law = { slug: string; title: string; url: string; ready: boolean };
import { plural, shortTitle, splitQuote } from "@/lib/text";
import { isLawSource, lawUri } from "@/lib/law";
import { applyFilters, type Filters, NO_FILTERS, readFilters, writeFilters } from "@/lib/findings";
import { DECISION_RU, FindingDecision, FindingFilters } from "./FindingControls";
import type { Selected } from "./SourceViewer";
import { copyText } from "@/lib/toast";
import { ErrorLine } from "./ErrorLine";
import { Loading, Skeleton, SkeletonText } from "./Skeleton";
import styles from "./ReviewPanel.module.css";
import ui from "./ui.module.css";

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
export function ReviewPanel({ notebookId, sources, canEdit, selected, onSelect, reviewId, onReviewChange, onSourcesChanged }: {
  notebookId: string;
  sources: Source[];
  canEdit: boolean;
  selected: Selected | null;
  onSelect: (s: Selected) => void;
  reviewId: string | null;
  onReviewChange: (id: string | null) => void;
  onSourcesChanged: () => Promise<unknown>;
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
    const { data, error } = await api.POST("/v1/notebooks/{notebook_id}/reviews", { params: { path }, body: { source_id: pick } });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setCurrent(data);
    setFiltersState(NO_FILTERS);
    onReviewChange(data.id);
    void loadList();
  }

  return (
    <div className={styles.panel}>
      {canEdit && <StartForm ready={ready} pick={pick} setPick={choose} busy={busy} running={isRunning(current)} onSubmit={start} />}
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
  const findings = review.findings;
  const shown = applyFilters(findings, filters);
  const filterable = review.status === "done" && findings.length > 0;
  return (
    <section className={styles.report} data-testid="review" data-status={review.status} aria-live="polite" data-print="report">
      <p className="print-only">Отчёт о проверке договора · ZanNote · {new Date().toLocaleDateString("ru-RU")}</p>
      <Summary review={review} />
      <ReportActions review={review} />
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
          Под этот фильтр пунктов нет.{" "}
          <button type="button" className={ui.linkBtn} onClick={() => setFilters(NO_FILTERS)}>Показать все пункты</button>
        </p>
      )}
      <p className="muted">Проверка помогает найти риски, но не заменяет юриста. Проверяйте актуальную редакцию закона на adilet.zan.kz.</p>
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
        <p className="muted">Загрузите договор: файлом (PDF, DOCX) или вставьте текст.</p>
      ) : laws === null ? (
        <p className="muted">Проверяем библиотеку законов…</p>
      ) : readyLaws.length === 0 ? (
        <p className="muted" data-testid="review-library-preparing">
          Законы из библиотеки ещё готовятся. Проверка станет доступна, когда хотя бы один закон будет готов.
        </p>
      ) : (
        <>
          <p className="muted">
            ZanNote сравнит каждый пункт договора с нормами закона. Законы берутся из библиотеки ZanNote,
            ссылки искать не нужно.
          </p>
          {canEdit && missing.length > 0 && (
            <button className="btn" type="button" onClick={addLaws} disabled={busy}
              aria-busy={busy} data-testid="review-add-library">
              {busy ? "Добавляем…" : `Добавить законы из библиотеки (${missing.length})`}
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

function StartForm({ ready, pick, setPick, busy, running, onSubmit }: {
  ready: Source[]; pick: string; setPick: (v: string) => void; busy: boolean; running: boolean;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <form onSubmit={onSubmit} className={styles.start}>
      <div className={styles.pick}>
        <label htmlFor="review-source">Какой документ проверить</label>
        <select id="review-source" value={pick} onChange={(e) => setPick(e.target.value)}
          disabled={ready.length === 0} data-testid="review-source">
          {ready.length === 0 && <option value="">Сначала добавьте источники слева</option>}
          {ready.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
        </select>
      </div>
      <button className="btn" type="submit" disabled={busy || running || !pick || ready.length < 2} aria-busy={busy || running}
        data-testid="review-start">
        {startLabel(busy, running)}
      </button>
    </form>
  );
}

function Summary({ review }: { review: ReviewDetail }) {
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
  const total = review.clause_total;
  const counting = review.status === "running" && total > 0;
  const title = review.status === "queued"
    ? "Проверка в очереди…"
    : counting ? `Проверяем пункты: ${review.clause_done} из ${total}` : "Разбираем договор на пункты…";
  return (
    <>
      <h2 className={styles.headline} data-testid="review-progress">{title}</h2>
      {counting ? (
        <div className={styles.progress} role="progressbar" aria-label="Проверено пунктов" aria-valuemin={0}
          aria-valuemax={total} aria-valuenow={review.clause_done}>
          <span style={{ width: `${Math.max(3, (100 * review.clause_done) / total)}%` }} />
        </div>
      ) : (
        <span className="indeterminate" role="progressbar" aria-label={title} />
      )}
      <p className={styles.counts}>
        Каждый пункт сверяется с нормами из блокнота. Страницу можно закрыть — проверка продолжится, и отчёт откроется здесь, когда вы вернётесь.
      </p>
    </>
  );
}

function ReportSkeleton() {
  return (
    <Loading label="Загружаем последнюю проверку…" style={{ display: "grid", gap: 14 }}>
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
  const body = f.clause_text.replace(/^\s*\d+(\.\d+)*\.?\s*/, "");
  return (
    <li className={styles.finding} data-verdict={f.verdict} data-decision={f.decision} data-finding-id={f.id} data-testid="finding">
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
      {f.suggestion && <Suggestion text={f.suggestion} clause={f.path.split(" > ").at(-1) ?? ""} />}
      {children}
    </li>
  );
}

/** A compliant rewrite of a conflicting clause, ready to paste into the contract (#263). */
function Suggestion({ text, clause }: { text: string; clause: string }) {
  return (
    <div className={styles.suggestion} data-testid="review-suggestion">
      <div className={styles.suggestionHead}>
        <span className={styles.suggestionLabel}>Как переписать</span>
        <button type="button" className="btn btn-quiet" data-print="hide" data-testid="review-suggestion-copy"
          aria-label={`Скопировать новую редакцию: ${clause}`}
          onClick={() => void copyText(text, "Новая редакция скопирована")}>
          Скопировать
        </button>
      </div>
      <p className={styles.suggestionText}>{text}</p>
      <p className={styles.suggestionNote}>Черновик ИИ по найденной норме. Проверьте перед подписанием.</p>
    </div>
  );
}

function History({ reviews, currentId, onOpen }: { reviews: Review[]; currentId?: string; onOpen: (id: string) => void }) {
  if (reviews.length < 2) return null;
  return (
    <nav className={styles.history} aria-label="Прошлые проверки">
      <h3>Прошлые проверки</h3>
      <ul>
        {reviews.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onOpen(r.id)} aria-current={r.id === currentId}>
              {r.source_title} — {historyStatus(r)}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function startLabel(busy: boolean, running: boolean): string {
  if (busy) return "Запускаем…";
  return running ? "Идёт проверка…" : "Проверить договор";
}

function historyStatus(r: Review): string {
  if (r.status === "done") return `нарушений: ${r.conflicts}`;
  if (r.status === "failed") return "не удалась";
  return "идёт проверка…";
}

function headline(conflicts: number): string {
  if (conflicts === 0) return "Противоречий с законом не найдено";
  return `${plural(conflicts, "пункт противоречит", "пункта противоречат", "пунктов противоречат")} закону`;
}

function failReason(code: string | null | undefined): string {
  if (code === "no_clauses_found") return "в нём не нашлось пунктов. Проверьте, что это текст договора.";
  if (code === "llm_unavailable") return "модель сейчас недоступна, попробуйте через минуту. Проверка не списана с лимита.";
  if (code === "timed_out") return "проверка не завершилась вовремя. Она не списана с лимита — запустите её ещё раз.";
  return "внутренняя ошибка, попробуйте ещё раз. Проверка не списана с лимита.";
}

/** Save the finished report as PDF (browser print dialog) or copy it as plain text. */
function ReportActions({ review }: { review: ReviewDetail }) {
  if (review.status !== "done") return null;
  return (
    <div className={styles.reportActions} data-print="hide">
      <button type="button" className="btn btn-quiet" onClick={() => window.print()} data-testid="report-pdf">
        Сохранить отчёт в PDF
      </button>
      <button type="button" className="btn btn-quiet" onClick={() => void copyText(reviewToText(review), "Отчёт скопирован")}
        data-testid="report-copy">
        Скопировать текстом
      </button>
    </div>
  );
}

function reviewToText(r: ReviewDetail): string {
  const items = r.findings.map((f) => {
    const why = f.explanation.map((s) => s.text + (s.citations.length ? ` [${s.citations.map((c) => `${c.source_title}, ${c.path}`).join("; ")}]` : "")).join(" ");
    const fix = f.suggestion ? `\n  Как переписать: «${f.suggestion}»` : "";
    const mine = f.decision !== "open" ? `\n  Решение: ${DECISION_RU[f.decision]}` : "";
    const note = f.note ? `\n  Заметка: ${f.note}` : "";
    return `${f.path}: ${VERDICT[f.verdict]}\n  «${f.clause_text.trim()}»${why ? `\n  ${why}` : ""}${fix}${mine}${note}`;
  });
  return [`Проверка: ${r.source_title}`, headline(r.conflicts), "", ...items, "", "ZanNote — не является юридической консультацией."].join("\n");
}
