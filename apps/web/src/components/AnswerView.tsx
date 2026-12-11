"use client";

import { memo, useState } from "react";
import { api, type Answer } from "@/lib/api/client";
import type { Selected } from "./SourceViewer";
import styles from "./AnswerView.module.css";

const REFUSAL: Record<string, string> = {
  insufficient_context: "В источниках этого блокнота нет ответа. Добавьте нужный закон или уточните вопрос.",
  llm_unavailable: "Модель сейчас недоступна. Ниже нет ответа, повторите вопрос через минуту.",
};

function AnswerViewImpl({ answer, selected, onSelect, readOnly = false }: {
  answer: Answer; selected?: Selected | null; onSelect?: (s: Selected) => void; readOnly?: boolean;
}) {
  const [shareUrl, setShareUrl] = useState<string | null>(null);

  async function publish() {
    const { data } = await api.POST("/v1/answers/{answer_id}/publish", { params: { path: { answer_id: answer.id } } });
    if (data) {
      setShareUrl(data.url);
      await navigator.clipboard?.writeText(data.url).catch(() => undefined);
    }
  }

  return (
    <article className={styles.answer} data-testid="answer" data-status={answer.status}>
      <p className={styles.question}>{answer.question}</p>
      {answer.status !== "ok" ? (
        <p className={styles.refusal}>{REFUSAL[answer.status]}</p>
      ) : (
        <p className={styles.body}>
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
            <span className="muted">Ссылка скопирована: <a href={shareUrl}>{shareUrl}</a></span>
          ) : (
            <button type="button" className={styles.link} onClick={publish}>Поделиться ответом</button>
          )}
        </div>
      )}
    </article>
  );
}

function shortTitle(t: string): string {
  return t.replace(/Трудовой кодекс( Республики Казахстан| РК)?/i, "ТК РК")
    .replace(/Налоговый кодекс( Республики Казахстан| РК)?/i, "НК РК")
    .replace(/Гражданский кодекс( Республики Казахстан| РК)?/i, "ГК РК").slice(0, 40);
}

export const AnswerView = memo(AnswerViewImpl);
