"use client";

import { useState } from "react";
import { api, errorText, type Finding, type ReviewDetail } from "@/lib/api/client";
import {
  DECISION_FILTER_KEY, DECISION_OPTIONS, type Filters, filterCounts, VERDICT_FILTER_KEY, VERDICT_OPTIONS,
} from "@/lib/findings";
import { toast } from "@/lib/toast";
import styles from "./ReviewPanel.module.css";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";

export const DECISION_KEY: Record<Finding["decision"], Key> = {
  open: "fd.decOpen",
  accepted: "fd.decAccepted",
  dismissed: "fd.decDismissed",
  edited: "fd.decEdited",
  deferred: "fd.decDeferred",
  verify: "fd.decVerify",
};

/** Two rows of chips: what the law says about a clause, and what the user decided about it. */
export function FindingFilters({ findings, filters, onChange }: {
  findings: Finding[]; filters: Filters; onChange: (f: Filters) => void;
}) {
  const { t } = useT();
  const counts = filterCounts(findings, filters);
  // offer the verdicts this review has; a count of 0 under the other filter still shows the chip
  // the newer statuses (edited, deferred, verify) appear once some finding has one
  const decisions = DECISION_OPTIONS.filter((d) => ["all", "open", "accepted", "dismissed"].includes(d) || d === filters.decision || findings.some((f) => f.decision === d));
  const verdicts = VERDICT_OPTIONS.filter((v) => v === "all" || v === filters.verdict || findings.some((f) => f.verdict === v));
  return (
    <div className={styles.filters} data-print="hide" data-testid="finding-filters">
      <div className={styles.chips} role="group" aria-label={t("fd.lawSaid")}>
        {verdicts.map((v) => (
          <button key={v} type="button" className={styles.chip} aria-pressed={filters.verdict === v}
            onClick={() => onChange({ ...filters, verdict: v })} data-testid={`filter-${v}`}>
            {t(VERDICT_FILTER_KEY[v])} <span className={styles.chipCount}>{counts.verdict[v]}</span>
          </button>
        ))}
      </div>
      <div className={styles.chips} role="group" aria-label={t("fd.yourCall")}>
        {decisions.map((d) => (
          <button key={d} type="button" className={styles.chip} aria-pressed={filters.decision === d}
            onClick={() => onChange({ ...filters, decision: d })} data-testid={`filter-status-${d}`}>
            {t(DECISION_FILTER_KEY[d])} <span className={styles.chipCount}>{counts.decision[d]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const hasDecisionOrNote = (f: Finding) => f.decision !== "open" || Boolean(f.note);

type Patch = { decision?: Finding["decision"]; note?: string };

/**
 * The user's call on one finding: accept it (will fix), dismiss it (not relevant) or reopen it, and
 * a private note. Saved on the server, so it is there after a reload and for co-editors (#273).
 */
export function FindingDecision({ f, path, canEdit, onSaved }: {
  f: Finding; path: { notebook_id: string; review_id: string }; canEdit: boolean;
  onSaved: (r: ReviewDetail) => void;
}) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(f.note ?? "");
  const [err, setErr] = useState<string | null>(null);

  async function save(body: Patch, done: string): Promise<boolean> {
    setBusy(true);
    setErr(null);
    const { data, error } = await api.PATCH("/v1/notebooks/{notebook_id}/reviews/{review_id}/findings/{finding_id}", {
      params: { path: { ...path, finding_id: f.id } }, body,
    });
    setBusy(false);
    if (error || !data) {
      setErr(errorText(error));
      return false;
    }
    onSaved(data);
    toast(done);
    return true;
  }

  if (!canEdit && !hasDecisionOrNote(f)) return null;
  return (
    <div className={styles.decision} data-print="decision" data-testid="finding-decision" data-decision={f.decision}>
      <div className={styles.decisionRow}>
        {f.decision !== "open" && <span className={styles.decisionBadge}>{t(DECISION_KEY[f.decision])}</span>}
        {canEdit && (
          <DecisionButtons decision={f.decision} busy={busy}
            onPick={(d, done) => void save({ decision: d }, done)}
            onNote={() => { setDraft(f.note ?? ""); setEditing(true); }} hasNote={Boolean(f.note)} />
        )}
      </div>
      {!editing && <NoteText note={f.note} />}
      {editing && (
        <NoteForm id={f.id} draft={draft} setDraft={setDraft} busy={busy} onCancel={() => setEditing(false)}
          onSave={() => void save({ note: draft }, draft.trim() ? t("fd.noteSaved") : t("fd.noteDeleted")).then((ok) => ok && setEditing(false))} />
      )}
      {err && <p className="error" role="alert">{err}</p>}
    </div>
  );
}

function DecisionButtons({ decision, busy, onPick, onNote, hasNote }: {
  decision: Finding["decision"]; busy: boolean; hasNote: boolean;
  onPick: (d: Finding["decision"], done: string) => void; onNote: () => void;
}) {
  const { t } = useT();
  return (
    <>
      {decision !== "accepted" && (
        <button type="button" className={styles.decisionBtn} disabled={busy} onClick={() => onPick("accepted", t("fd.acceptedToast"))}
          data-testid="finding-accept">{t("fd.accept")}</button>
      )}
      {decision !== "dismissed" && (
        <button type="button" className={styles.decisionBtn} disabled={busy} onClick={() => onPick("dismissed", t("fd.dismissedToast"))}
          data-testid="finding-dismiss">{t("fd.dismiss")}</button>
      )}
      {decision !== "open" && (
        <button type="button" className={styles.decisionBtn} disabled={busy} onClick={() => onPick("open", t("fd.reopenedToast"))}
          data-testid="finding-reopen">{t("fd.reopen")}</button>
      )}
      <button type="button" className={styles.decisionBtn} disabled={busy} onClick={onNote} data-testid="finding-note-edit">
        {hasNote ? t("fd.editNote") : t("fd.note")}
      </button>
    </>
  );
}

function NoteForm({ id, draft, setDraft, busy, onSave, onCancel }: {
  id: string; draft: string; setDraft: (v: string) => void; busy: boolean; onSave: () => void; onCancel: () => void;
}) {
  const { t } = useT();
  return (
    <form className={styles.noteForm} onSubmit={(e) => { e.preventDefault(); onSave(); }}>
      <label className="sr-only" htmlFor={`note-${id}`}>{t("fd.noteLabel")}</label>
      <textarea id={`note-${id}`} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2000} rows={3}
        placeholder={t("fd.notePlaceholder")} autoFocus data-testid="finding-note-input" />
      <div className={styles.noteActions}>
        <button type="submit" className="btn" disabled={busy} aria-busy={busy} data-testid="finding-note-save">
          {busy ? t("common.saving") : t("fd.saveNote")}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onCancel} disabled={busy}>{t("common.cancel")}</button>
      </div>
    </form>
  );
}

function NoteText({ note }: { note: string | null | undefined }) {
  return note ? <p className={styles.note} data-testid="finding-note">{note}</p> : null;
}
