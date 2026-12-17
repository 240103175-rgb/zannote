"use client";

import { memo, useEffect, useState } from "react";
import { api, type Answer } from "@/lib/api/client";
import { answerToText, shortTitle } from "@/lib/text";
import { copyText, toast } from "@/lib/toast";
import { Spinner, SkeletonText } from "./Skeleton";
import type { Selected } from "./SourceViewer";
import styles from "./AnswerView.module.css";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";

const REFUSAL: Record<string, Key> = { insufficient_context: "ans.noContext", llm_unavailable: "ans.llmDown" };

function AnswerViewImpl({ answer, selected, onSelect, readOnly = false }: {
  answer: Answer; selected?: Selected | null; onSelect?: (s: Selected) => void; readOnly?: boolean;
}) {
  const { t } = useT();
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  async function publish() {
    setPublishing(true);
    const { data } = await api.POST("/v1/answers/{answer_id}/publish", { params: { path: { answer_id: answer.id } } })
      .catch(() => ({ data: undefined }));
    setPublishing(false);
    if (!data) return toast(t("ans.linkFailed"));
    setShareUrl(data.url);
    await copyText(data.url, t("ans.linkCopied"));
  }

  return (
    <article className={styles.answer} data-testid="answer" data-status={answer.status} data-answer-id={answer.id}>
      <p className={styles.question} data-content>{answer.question}</p>
      {answer.status !== "ok" ? (
        <p className={styles.refusal} data-testid="answer-refusal">
          {t(REFUSAL[answer.status] ?? "ans.llmDown")}
          {answer.quota_refunded && <> {t("ans.refunded")}</>}
        </p>
      ) : (
        <p className={styles.body} data-content>
          {answer.sentences.map((s, i) => (
            <span key={i}>
              {s.text}
              {s.citations.map((c) => (
                <button key={c.chunk_id} type="button" className="cite" data-testid="cite"
                  aria-pressed={selected?.citation.chunk_id === c.chunk_id && selected.claim === s.text}
                  onClick={() => onSelect?.({ citation: c, claim: s.text })}
                  title={c.snippet} disabled={readOnly && !onSelect}>
                  {shortTitle(c.source_title)}, {c.path.split(" > ").slice(-2).join(", ")}
                </button>
              ))}{" "}
            </span>
          ))}
        </p>
      )}
      {!readOnly && answer.status === "ok" && (
        <div className={styles.actions}>
          {shareUrl ? (
            <span className="muted">{t("ans.linkShown")} <a href={shareUrl}>{shareUrl}</a></span>
          ) : (
            <button type="button" className={styles.link} onClick={() => void publish()} disabled={publishing} aria-busy={publishing}>
              {publishing ? <><Spinner /> {t("ans.creatingLink")}</> : t("ans.share")}
            </button>
          )}
          <button type="button" className={styles.link} onClick={() => void copyText(answerToText(answer, t), t("ans.copied"))}
            data-testid="copy-answer">
            {t("ans.copy")}
          </button>
        </div>
      )}
    </article>
  );
}

export const AnswerView = memo(AnswerViewImpl);

/**
 * What the pipeline does while the user waits: find the norms, write, check every citation.
 * The steps advance on a timer (the API answers in one response), so they describe the work,
 * not a server-reported percentage.
 */
const STAGES: [number, Key][] = [
  [0, "ans.stage1"],
  [1800, "ans.stage2"],
  [7000, "ans.stage3"],
];
const SLOW_MS = 20_000;

export function PendingAnswer({ question }: { question: string }) {
  const { t } = useT();
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const timer = setInterval(() => setElapsed(Date.now() - t0), 400);
    return () => clearInterval(timer);
  }, []);
  const stage = STAGES.filter(([at]) => elapsed >= at).length - 1;
  return (
    <article className={`${styles.answer} ${styles.pending} rise`} data-testid="answer-pending" aria-busy="true">
      <p className={styles.question} data-content>{question}</p>
      <span className="sr-only">{t("ans.searching")}</span>
      <ol className={styles.stages} aria-hidden="true">
        {STAGES.map(([, text], i) => {
          const state = i < stage ? "done" : i === stage ? "active" : "todo";
          return (
            <li key={text} data-state={state}>
              <span className={styles.stageIcon}>{state === "done" ? "✓" : state === "active" ? <Spinner /> : null}</span>
              {t(text)}
            </li>
          );
        })}
      </ol>
      <SkeletonText lines={3} />
      {elapsed >= SLOW_MS && (
        <p className={styles.slow}>{t("ans.slow")}</p>
      )}
    </article>
  );
}
