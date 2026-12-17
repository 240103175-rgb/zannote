"use client";

import { useEffect, useState } from "react";
import type { Citation, Finding } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { nextOpen, step } from "@/lib/studio";
import { Dialog } from "@/components/Dialog";
import type { Ctx, Patch } from "./Studio";
import styles from "./Studio.module.css";

const AUTO_KEY = "zn.studio.autoNext";

/** #404 sequential review: after a decision go to the next undecided finding (a saved choice). */
function useAutoNext(): [boolean, (v: boolean) => void] {
  const [auto, setAuto] = useState(false);
  useEffect(() => { setAuto(window.localStorage.getItem(AUTO_KEY) === "1"); }, []);
  const set = (v: boolean) => { setAuto(v); window.localStorage.setItem(AUTO_KEY, v ? "1" : "0"); };
  return [auto, set];
}

export function firstCitation(f: Finding): Citation | null {
  for (const s of f.explanation) if (s.citations[0]) return s.citations[0];
  return null;
}

/**
 * The review controls, pinned to the bottom of the finding panel (#404): where the finding stands
 * in the review (server counters only), the decisions, undo, previous / next. The legal
 * explanation above can be as long as it needs; these stay in reach.
 */
export function ReviewBar({ ctx, f, onSource }: { ctx: Ctx; f: Finding; onSource: (c: Citation) => void }) {
  const [mode, setMode] = useState<"none" | "edit" | "reject">("none");
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useAutoNext();
  const run = async (p: Patch, advance = true) => {
    setBusy(true);
    const ok = await ctx.decide(f, p);
    setBusy(false);
    if (!ok) return;
    setMode("none");
    const next = advance && auto ? nextOpen(ctx.findings, f.id) : null;
    if (next) ctx.select(next.id);
  };
  return (
    <div className={styles.reviewBar} data-testid="review-bar" data-print="hide">
      {mode === "edit" && <EditForm f={f} busy={busy} onCancel={() => setMode("none")}
        onSave={(text) => void run({ decision: "edited", edited_text: text })} />}
      {mode === "reject" && <RejectForm busy={busy} onCancel={() => setMode("none")}
        onSave={(reason) => void run({ decision: "dismissed", reject_reason: reason })} />}
      <Progress ctx={ctx} f={f} auto={auto} setAuto={setAuto} onSource={onSource} />
      {ctx.canEdit && <Decisions ctx={ctx} f={f} busy={busy} run={run} setMode={setMode} />}
    </div>
  );
}

function Progress({ ctx, f, auto, setAuto, onSource }: {
  ctx: Ctx; f: Finding; auto: boolean; setAuto: (v: boolean) => void; onSource: (c: Citation) => void;
}) {
  const { t } = useT();
  const st = ctx.review.stats;
  const n = ctx.findings.findIndex((x) => x.id === f.id) + 1;
  const pct = st.issues ? Math.round((st.issues_decided / st.issues) * 100) : 100;
  const cite = firstCitation(f);
  const go = (dir: 1 | -1) => { const x = step(ctx.findings, f.id, dir); if (x) ctx.select(x.id); };
  return (
    <div className={styles.barTop}>
      <div className={styles.barNav}>
        <button type="button" className={styles.barBtn} onClick={() => go(-1)} title={t("rb.prevTip")} aria-label={t("rb.prevTip")} data-testid="bar-prev">‹</button>
        <span className={styles.barPos} data-testid="bar-position" aria-live="polite">
          {t("rb.position", { n, total: ctx.findings.length })}
        </span>
        <button type="button" className={styles.barBtn} onClick={() => go(1)} title={t("rb.nextTip")} aria-label={t("rb.nextTip")} data-testid="bar-next">›</button>
        {cite && <button type="button" className={styles.barBtn} onClick={() => onSource(cite)} title={t("rb.sourceTip")}
          data-testid="bar-source">§ {t("rb.source")}</button>}
      </div>
      <div className={styles.barStats} data-testid="bar-stats">
        <span>{t("rb.resolved", { done: st.issues_decided, total: st.issues })}</span>
        <span>{t("rb.remaining", { n: st.issues_open })}</span>
        <span className={styles.barTrack} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}
          aria-label={t("rb.progress")}><i style={{ width: `${pct}%` }} /></span>
        <label className={styles.barAuto} title={t("rb.autoTip")}>
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} data-testid="bar-auto" />
          {t("rb.auto")}
        </label>
      </div>
    </div>
  );
}

type Item = { id: string; key: Key; tip: Key; icon: string; show: boolean; go: () => void; main?: boolean };

function Decisions({ ctx, f, busy, run, setMode }: {
  ctx: Ctx; f: Finding; busy: boolean; run: (p: Patch, advance?: boolean) => Promise<void>; setMode: (m: "edit" | "reject") => void;
}) {
  const { t } = useT();
  const [help, setHelp] = useState(false);
  const d = f.decision;
  const comment = () => {
    const box = document.getElementById("finding-comments");
    box?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    box?.querySelector<HTMLElement>("textarea, input")?.focus({ preventScroll: true });
  };
  const main: Item[] = [
    { id: "accept", key: "st.accept", tip: "dc.accept.tip", icon: "✓", show: !!f.suggestion && d !== "accepted", go: () => void run({ decision: "accepted" }), main: true },
    { id: "reject", key: "st.reject", tip: "dc.reject.tip", icon: "✕", show: d !== "dismissed", go: () => setMode("reject") },
    { id: "edit", key: "st.edit", tip: "dc.edit.tip", icon: "✎", show: true, go: () => setMode("edit") },
    { id: "comment", key: "dc.comment", tip: "dc.comment.tip", icon: "💬", show: true, go: comment },
    { id: "defer", key: "st.defer", tip: "dc.defer.tip", icon: "⏱", show: d !== "deferred", go: () => void run({ decision: "deferred" }) },
    { id: "undo", key: "st.undo", tip: "rb.undoTip", icon: "↶", show: true, go: () => void ctx.undo(f) },
  ];
  return (
    <div className={styles.decide} role="group" aria-label={t("dc.group")} aria-busy={busy}>
      {main.filter((x) => x.show).map((x) => (
        <button key={x.id} type="button" className={styles.decideBtn} data-main={x.main || undefined} data-kind={x.id}
          disabled={busy && x.id !== "comment"} onClick={x.go} title={t(x.tip)} data-testid={`studio-${x.id}`}>
          <span aria-hidden="true" className={styles.decideIcon}>{x.icon}</span>{t(x.key)}
        </button>
      ))}
      <More f={f} busy={busy} run={run} onHelp={() => setHelp(true)} />
      {busy && <span className={styles.decideBusy} role="status">{t("dc.saving")}</span>}
      {help && <ShortcutsDialog onClose={() => setHelp(false)} />}
    </div>
  );
}

/** Less frequent decisions, in a small menu so the bar stays calm. */
function More({ f, busy, run, onHelp }: {
  f: Finding; busy: boolean; run: (p: Patch, advance?: boolean) => Promise<void>; onHelp: () => void;
}) {
  const { t } = useT();
  const d = f.decision;
  return (
    <details className={styles.barMore} data-testid="bar-more">
      <summary title={t("rb.more")} aria-label={t("rb.more")}>⋯</summary>
      <div className={styles.barMenu} role="menu">
        {d !== "verify" && <button type="button" role="menuitem" disabled={busy} title={t("dc.verify.tip")}
          onClick={() => void run({ decision: "verify" })} data-testid="studio-verify">⚖ {t("st.verify")}</button>}
        {d !== "open" && <button type="button" role="menuitem" disabled={busy} title={t("dc.reopen.tip")}
          onClick={() => void run({ decision: "open" }, false)} data-testid="studio-reopen">↺ {t("st.reopen")}</button>}
        <button type="button" role="menuitem" onClick={onHelp} data-testid="bar-shortcuts">⌨ {t("rb.shortcuts")}</button>
      </div>
    </details>
  );
}

function EditForm({ f, busy, onCancel, onSave }: { f: Finding; busy: boolean; onCancel: () => void; onSave: (text: string) => void }) {
  const { t } = useT();
  const [text, setText] = useState(f.edited_text ?? f.suggestion ?? f.clause_text);
  return (
    <div className={styles.editBox}>
      <label htmlFor="studio-edit">{t("st.yourWording")}</label>
      <textarea id="studio-edit" value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={4000}
        data-testid="studio-edit-text" autoFocus />
      <div className={styles.dialogBtns}>
        <button type="button" className="btn btn-quiet" onClick={onCancel}>{t("st.cancel")}</button>
        <button type="button" className="btn" disabled={busy || !text.trim()} aria-busy={busy} data-testid="studio-edit-save"
          onClick={() => onSave(text)}>{t("st.save")}</button>
      </div>
    </div>
  );
}

function RejectForm({ busy, onCancel, onSave }: { busy: boolean; onCancel: () => void; onSave: (reason: string) => void }) {
  const { t } = useT();
  const [reason, setReason] = useState("");
  return (
    <div className={styles.editBox}>
      <label htmlFor="studio-reason">{t("st.rejectReason")}</label>
      <input id="studio-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000}
        data-testid="studio-reason" autoFocus />
      <div className={styles.dialogBtns}>
        <button type="button" className="btn btn-quiet" onClick={onCancel}>{t("st.cancel")}</button>
        <button type="button" className="btn" disabled={busy} aria-busy={busy} data-testid="studio-reject-save"
          onClick={() => onSave(reason)}>{t("st.reject")}</button>
      </div>
    </div>
  );
}

export const SHORTCUTS: [string, Key][] = [
  ["J", "rb.k.next"], ["K", "rb.k.prev"], ["/", "rb.k.search"], ["O", "rb.k.source"],
  ["Shift + A", "rb.k.accept"], ["Shift + R", "rb.k.reject"], ["U", "rb.k.undo"],
  ["Esc", "rb.k.close"], ["?", "rb.k.help"],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  return (
    <Dialog title={t("rb.shortcuts")} onClose={onClose}>
      <dl className={styles.keys} data-testid="shortcuts-dialog">
        {SHORTCUTS.map(([k, label]) => (
          <div key={k}><dt><kbd>{k}</kbd></dt><dd>{t(label)}</dd></div>
        ))}
      </dl>
      <p className={styles.small}>{t("rb.k.note")}</p>
    </Dialog>
  );
}
