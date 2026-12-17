"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, type Finding, type ReviewDetail } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { byRisk, RISKS, sevOf } from "@/lib/studio";
import { findingLabel } from "./NavList";
import { statusKey } from "./Studio";
import styles from "./Print.module.css";

type Comment = { id: string; author: string; body: string; quote?: string | null };
type Event = { id: string; action: string; actor?: string | null; created_at: string };
const ALL_PARTS = ["summary", "findings", "suggestions", "citations", "comments", "history"];

function useData(notebookId: string, reviewId: string, parts: string[]) {
  const path = useMemo(() => ({ notebook_id: notebookId, review_id: reviewId }), [notebookId, reviewId]);
  const [review, setReview] = useState<ReviewDetail | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  useEffect(() => {
    void api.GET("/v1/notebooks/{notebook_id}/reviews/{review_id}", { params: { path } }).then(({ data }) => setReview(data ?? null));
    void api.GET("/v1/notebooks/{notebook_id}/reviews/{review_id}/draft", { params: { path } }).then(({ data }) => setDraft(data?.draft ?? null));
    if (parts.includes("comments")) {
      void api.GET("/v1/notebooks/{notebook_id}/reviews/{review_id}/comments", { params: { path } }).then(({ data }) => setComments(data?.items ?? []));
    }
    if (parts.includes("history")) {
      void api.GET("/v1/notebooks/{notebook_id}/reviews/{review_id}/events", { params: { path } }).then(({ data }) => setEvents(data?.items ?? []));
    }
  }, [path, parts]);
  return { review, draft, comments, events };
}

/**
 * A printable page: the corrected contract alone (no comments, no analysis), or the review report
 * with the parts the user chose. The browser's print dialog saves it as PDF.
 */
export function PrintView({ notebookId, reviewId }: { notebookId: string; reviewId: string }) {
  const { t } = useT();
  const [q] = useState(() => (typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search)));
  const doc = q.get("doc") === "draft" ? "draft" : "report";
  const parts = useMemo(() => (q.getAll("include").length ? q.getAll("include") : ALL_PARTS), [q]);
  const { review, draft, comments, events } = useData(notebookId, reviewId, parts);
  if (!review || draft === null) return <p className={styles.wait}>{t("st.loading")}</p>;
  const title = review.title ?? review.source_title;
  return (
    <main className={styles.page} data-testid="print-page" data-print="report" data-doc={doc}>
      <div className={styles.bar} data-print="hide">
        <Link href={`/app/n/${notebookId}/review/${reviewId}`}>{t("st.backToStudio")}</Link>
        <button type="button" className="btn" onClick={() => window.print()} data-testid="print-go">{t("st.printBtn")}</button>
        <span className="muted">{t("st.printNote")}</span>
      </div>
      {doc === "draft"
        ? <DraftSheet title={title} draft={draft} />
        : <ReportSheet review={review} title={title} parts={parts} comments={comments} events={events} />}
    </main>
  );
}

function DraftSheet({ title, draft }: { title: string; draft: string }) {
  return (
    <article className={styles.sheet}>
      <h1>{title}</h1>
      <pre className={styles.text} data-content data-testid="print-draft">{draft}</pre>
    </article>
  );
}

function ReportSheet({ review, title, parts, comments, events }: {
  review: ReviewDetail; title: string; parts: string[];
  comments: ReturnType<typeof useData>["comments"]; events: ReturnType<typeof useData>["events"];
}) {
  const { t, tag } = useT();
  const showFindings = parts.includes("findings") || parts.includes("suggestions");
  return (
    <article className={styles.sheet}>
      <h1>{t("st.reportTitle", { title })}</h1>
      <p className={styles.note}>{t("rv.disclaimer")}</p>
      <p className={styles.meta}>{new Date().toLocaleDateString(tag)} · {t(`st.type.${review.contract_type ?? "other"}` as Key)} · {t(`st.mode.${review.mode}` as Key)}</p>
      {parts.includes("summary") && <Summary review={review} />}
      {showFindings && <Findings review={review} parts={parts} />}
      {parts.includes("comments") && comments.length > 0 && (
        <section><h2>{t("st.tabComments")}</h2><ul>{comments.map((c) => <li key={c.id} data-content>{c.author}: {c.quote ? `«${c.quote.slice(0, 80)}» — ` : ""}{c.body}</li>)}</ul></section>
      )}
      {parts.includes("history") && events.length > 0 && (
        <section><h2>{t("st.tabActivity")}</h2><ul>{events.map((e) => <li key={e.id}>{new Date(e.created_at).toLocaleString(tag)} · {e.actor ?? "—"} · {e.action}</li>)}</ul></section>
      )}
    </article>
  );
}

function Summary({ review }: { review: ReviewDetail }) {
  const { t } = useT();
  const sev = review.by_severity ?? {};
  return (
    <section>
      <h2>{t("st.part.summary")}</h2>
      <p>{t("st.printSummary", {
        clauses: review.clause_total, conflicts: review.conflicts, missing: review.missing,
        critical: sev.critical ?? 0, compliant: review.compliant,
      })}</p>
    </section>
  );
}

function Findings({ review, parts }: { review: ReviewDetail; parts: string[] }) {
  const { t } = useT();
  const items = byRisk(review.findings).filter((f) => RISKS.includes(sevOf(f)) || f.kind === "missing");
  return (
    <section>
      <h2>{t("st.part.findings")}</h2>
      {items.length === 0 && <p>{t("st.none")}</p>}
      {items.map((f) => <Item key={f.id} f={f} parts={parts} />)}
    </section>
  );
}

function Item({ f, parts }: { f: Finding; parts: string[] }) {
  const { t } = useT();
  const wording = f.decision === "edited" ? f.edited_text : f.suggestion;
  return (
    <div className={styles.item} data-sev={sevOf(f)}>
      <h3>{findingLabel(f, t)} · {t(`st.sev.${sevOf(f)}` as Key)} · {t(statusKey(f.decision))}</h3>
      {f.clause_text && <blockquote data-content>{f.clause_text}</blockquote>}
      {f.explanation.map((s, i) => (
        <p key={i} data-content>{s.text}{parts.includes("citations") && s.citations.length > 0 && (
          <span className={styles.cite}> [{s.citations.map((c) => `${c.source_title}, ${c.path}`).join("; ")}]</span>
        )}</p>
      ))}
      {(f.calculations ?? []).map((c, i) => <p key={i}><code>{c.expr}</code></p>)}
      {f.consequences && <p data-content>{t("st.consequences")}: {f.consequences}</p>}
      {parts.includes("suggestions") && wording && <p className={styles.wording} data-content>{t("st.suggestion")}: {wording}</p>}
    </div>
  );
}
