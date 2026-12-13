"use client";

import { memo, useState } from "react";
import { api, errorText, type Answer } from "@/lib/api/client";
import { ErrorLine } from "./ErrorLine";

/**
 * Owns the question text so keystrokes re-render only this box, not the whole workspace
 * (answers, sources, viewer) — keeps typing cheap as the answer thread grows.
 */
export const AskBox = memo(function AskBox({ notebookId, disabled, onAnswer, className }: {
  notebookId: string; disabled: boolean; onAnswer: (a: Answer) => void; className?: string;
}) {
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    setAsking(true);
    setErr(null);
    const { data, error } = await api.POST("/v1/notebooks/{notebook_id}/questions", {
      params: { path: { notebook_id: notebookId } }, body: { text: q },
    });
    setAsking(false);
    if (error) return setErr(errorText(error));
    setQ("");
    onAnswer(data);
  }

  return (
    <>
      <form className={className} onSubmit={ask}>
        <label htmlFor="q" className="sr-only">Вопрос</label>
        <textarea id="q" rows={2} minLength={3} maxLength={2000} required value={q}
          onChange={(e) => setQ(e.target.value)} disabled={disabled}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
          placeholder="Например: можно ли уволить сотрудника на больничном?" data-testid="question" />
        <button className="btn" type="submit" disabled={asking || disabled} data-testid="ask">
          {asking ? "Ищем в источниках…" : "Спросить"}
        </button>
      </form>
      <ErrorLine text={err} style={{ padding: "0 32px" }} />
    </>
  );
});
