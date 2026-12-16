"use client";

import { memo, useEffect, useRef, useState } from "react";
import { api, errorText, type Answer } from "@/lib/api/client";
import { ErrorLine } from "./ErrorLine";
import { useT } from "@/lib/i18n/client";
import styles from "./AskBox.module.css";

const MAX = 2000;

/** A question put into the box from outside (an example chip); `n` makes the same text count twice. */
export type Seed = { text: string; n: number };

/**
 * Owns the question text so keystrokes re-render only this box, not the whole workspace
 * (answers, sources, viewer) — keeps typing cheap as the answer thread grows.
 *
 * The box empties the moment a question is sent: the workspace shows it in the thread with
 * live progress (onAsk), and puts it back here if the request fails.
 */
export const AskBox = memo(function AskBox({ notebookId, disabledReason, seed, onAsk, onAnswer, onFail, className }: {
  notebookId: string; disabledReason: string | null; seed?: Seed | null;
  onAsk: (question: string) => void; onAnswer: (a: Answer) => void; onFail: () => void; className?: string;
}) {
  const { t } = useT();
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const disabled = disabledReason !== null;

  // "/" anywhere on the page (outside a field) jumps to the question box
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inField = e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]");
      if (e.key !== "/" || e.ctrlKey || e.metaKey || inField) return;
      e.preventDefault();
      box.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!seed) return;
    setQ(seed.text);
    box.current?.focus();
  }, [seed]);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const text = q.trim();
    if (asking || text.length < 3) return;
    setAsking(true);
    setErr(null);
    setQ("");
    onAsk(text);
    const { data, error } = await api.POST("/v1/notebooks/{notebook_id}/questions", {
      params: { path: { notebook_id: notebookId } }, body: { text },
    }).catch(() => ({ data: undefined, error: "network" as const }));
    setAsking(false);
    if (!data) {
      onFail();
      setQ((now) => now || text); // give the question back unless a new one is already being typed
      return setErr(error === "network" ? t("ask.offline") : errorText(error));
    }
    onAnswer(data);
  }

  return (
    <div className={className}>
      <form className={styles.row} onSubmit={ask}>
        <label htmlFor="q" className="sr-only">{t("ask.label")}</label>
        <textarea ref={box} id="q" rows={2} minLength={3} maxLength={MAX} required value={q}
          onChange={(e) => setQ(e.target.value)} disabled={disabled} aria-describedby="q-hint"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
          placeholder={disabledReason ?? t("ask.placeholder")}
          title={t("ask.shortcut")} data-testid="question" />
        <button className="btn" type="submit" disabled={asking || disabled} aria-busy={asking} data-testid="ask">
          {asking ? t("ask.asking") : t("ask.ask")}
        </button>
      </form>
      <ErrorLine text={err} />
      <p id="q-hint" className={styles.hint}>
        <span className="hide-sm"><kbd>Enter</kbd> — {t("ask.send")}, <kbd>Shift</kbd>+<kbd>Enter</kbd> — {t("ask.newline")}.</span>
        {q.length > MAX - 300 && <span className={styles.count}> {t("ask.chars", { n: q.length, max: MAX })}</span>}
      </p>
    </div>
  );
});
