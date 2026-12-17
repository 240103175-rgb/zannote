"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorText, type Finding } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";
import { useT } from "@/lib/i18n/client";
import type { Key, T } from "@/lib/i18n/core";
import { toast } from "@/lib/toast";
import { diffStats, diffWords } from "@/lib/redline";
import { Dialog } from "@/components/Dialog";
import { ErrorLine } from "@/components/ErrorLine";
import { findingLabel } from "./NavList";
import { statusKey, type Ctx } from "./Studio";
import { download, exportPath } from "./Toolbar";
import styles from "./Studio.module.css";
import { fmtDate } from "@/lib/i18n/format";

type Version = components["schemas"]["VersionOut"];
type Comment = components["schemas"]["CommentOut"];
type Event = components["schemas"]["EventOut"];

function when(iso: string, tag: string): string {
  return fmtDate(tag, iso, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }, true);
}

function versionTitle(v: Version, t: T): string {
  if (v.kind === "manual" && v.label) return v.label;
  const kind = (["initial", "accept", "edit", "bulk", "manual", "restore"].includes(v.kind) ? v.kind : "manual") as string;
  const label = v.kind === "accept" || v.kind === "edit" ? v.label.split(" > ").at(-1) ?? v.label : v.label;
  return t(`st.vk.${kind}` as Key, { label });
}

/** Versions of the working draft; restoring creates a new version, so history only grows. */
export function VersionsPanel({ ctx, rev, original }: { ctx: Ctx; rev: number; original: string }) {
  const { t, tag } = useT();
  const [items, setItems] = useState<Version[] | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<number | null>(null);
  const [compare, setCompare] = useState<{ n: number; text: string } | null>(null);
  const load = useCallback(async () => {
    const { data } = await api.GET("/v1/notebooks/{notebook_id}/reviews/{review_id}/versions", { params: { path: ctx.path } });
    setItems(data?.items ?? []);
  }, [ctx.path]);
  useEffect(() => { void load(); }, [load, rev]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await api.POST("/v1/notebooks/{notebook_id}/reviews/{review_id}/versions", {
      params: { path: ctx.path }, body: { label },
    });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setLabel("");
    toast(t("st.versionSaved", { n: data.n }));
    void load();
  }
  async function restore(n: number) {
    setRestoring(null);
    const { error } = await api.POST("/v1/notebooks/{notebook_id}/reviews/{review_id}/versions/{n}/restore", {
      params: { path: { ...ctx.path, n } },
    });
    if (error) return setErr(errorText(error));
    toast(t("st.restored", { n }));
    await ctx.reload();
  }
  async function showCompare(n: number) {
    const { data } = await api.GET("/v1/notebooks/{notebook_id}/reviews/{review_id}/versions/{n}", { params: { path: { ...ctx.path, n } } });
    if (data) setCompare({ n, text: data.text });
  }
  return (
    <div className={styles.pad} data-testid="studio-versions">
      {ctx.canEdit && ctx.review.status === "done" && (
        <form className={styles.inlineForm} onSubmit={save}>
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t("st.versionPh")} maxLength={200}
            aria-label={t("st.versionPh")} data-testid="version-label" />
          <button type="submit" className="btn" disabled={busy} aria-busy={busy} data-testid="version-save">{t("st.saveVersion")}</button>
        </form>
      )}
      <ErrorLine text={err} />
      {items && items.length === 0 && <p className="muted">{t("st.noVersions")}</p>}
      <ol className={styles.timeline}>
        {items?.map((v, i) => (
          <li key={v.n} data-testid="version-item" data-kind={v.kind}>
            <div className={styles.tlHead}>
              <strong>{t("st.versionN", { n: v.n })}</strong>
              <span className="muted">{when(v.created_at, tag)}</span>
            </div>
            <p data-content={v.kind === "manual" || v.kind === "accept" || v.kind === "edit" ? true : undefined}>{versionTitle(v, t)}</p>
            <div className={styles.tlBtns}>
              <button type="button" className={styles.link} onClick={() => void download(exportPath(ctx, "docx", v.n), t("st.exportFailed"))}>{t("st.download")}</button>
              {v.kind !== "initial" && <button type="button" className={styles.link} onClick={() => void showCompare(v.n)}>{t("st.compare")}</button>}
              {ctx.canEdit && i > 0 && (
                <button type="button" className={styles.link} onClick={() => setRestoring(v.n)} data-testid="version-restore">{t("st.restore")}</button>
              )}
            </div>
          </li>
        ))}
      </ol>
      {restoring !== null && (
        <Dialog title={t("st.restore")} onClose={() => setRestoring(null)}>
          <p>{t("st.restoreAsk", { n: restoring })}</p>
          <div className={styles.dialogBtns}>
            <button type="button" className="btn btn-quiet" onClick={() => setRestoring(null)}>{t("st.cancel")}</button>
            <button type="button" className="btn" onClick={() => void restore(restoring)} data-testid="version-restore-confirm">{t("st.restore")}</button>
          </div>
        </Dialog>
      )}
      {compare && <CompareDialog n={compare.n} a={original} b={compare.text} onClose={() => setCompare(null)} />}
    </div>
  );
}

function CompareDialog({ n, a, b, onClose }: { n: number; a: string; b: string; onClose: () => void }) {
  const { t } = useT();
  const segs = diffWords(a, b);
  const s = diffStats(segs);
  return (
    <Dialog title={`${t("st.versionN", { n })} — ${t("st.compare")}`} onClose={onClose}>
      <p className={styles.legend}><ins>{t("st.added")}</ins> <del>{t("st.removed")}</del> · {t("st.diffStats", s)}</p>
      <pre className={`${styles.docText} ${styles.compare}`} data-content>
        {segs.map((x, i) => x.kind === "same" ? <span key={i}>{x.text}</span> : x.kind === "add" ? <ins key={i}>{x.text}</ins> : <del key={i}>{x.text}</del>)}
      </pre>
    </Dialog>
  );
}

/** Comments on the review or on one finding; only the author edits, resolves or deletes. */
/** The finding a comment points at: its own finding, or the clause around its quoted text. */
function target(c: Comment, findings: Finding[]): Finding | undefined {
  if (c.finding_id) return findings.find((f) => f.id === c.finding_id);
  if (c.char_start === null || c.char_start === undefined) return undefined;
  const at = c.char_start;
  return findings.find((f) => f.kind !== "missing" && f.char_start <= at && at < f.char_end);
}

function CommentItem({ c, findings, showWhere, onSelect, patch, remove }: {
  c: Comment; findings: Finding[]; showWhere: boolean; onSelect?: (id: string) => void;
  patch: (c: Comment, change: { resolved?: boolean; body?: string }) => Promise<boolean>; remove: (c: Comment) => Promise<void>;
}) {
  const { t, tag } = useT();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(c.body);
  const where = showWhere ? target(c, findings) : undefined;
  const who = c.mine ? t("st.you") : c.author;
  return (
    <li data-resolved={c.resolved || undefined} data-testid="comment">
      <div className={styles.tlHead}>
        <strong data-content={c.mine ? undefined : true}>{who}</strong>
        <span className="muted">{when(c.created_at, tag)}</span>
      </div>
      {where && (
        <button type="button" className={styles.link} onClick={() => onSelect?.(where.id)} data-testid="comment-goto">
          {t("st.onClause", { path: findingLabel(where, t) })}
        </button>
      )}
      {c.quote && <p className={styles.small} data-content>«{c.quote.slice(0, 160)}»</p>}
      {editing
        ? <EditBox text={text} setText={setText} onCancel={() => setEditing(false)}
            onSave={() => void patch(c, { body: text }).then((ok) => ok && setEditing(false))} />
        : <p data-content>{c.body}</p>}
      {c.mine && !editing && <CommentButtons c={c} patch={patch} remove={remove} onEdit={() => setEditing(true)} />}
    </li>
  );
}

function CommentButtons({ c, patch, remove, onEdit }: {
  c: Comment; patch: (c: Comment, change: { resolved?: boolean }) => Promise<boolean>; remove: (c: Comment) => Promise<void>; onEdit: () => void;
}) {
  const { t } = useT();
  return (
    <div className={styles.tlBtns}>
      <button type="button" className={styles.link} onClick={() => void patch(c, { resolved: !c.resolved })}>
        {c.resolved ? t("st.unresolve") : t("st.resolve")}
      </button>
      <button type="button" className={styles.link} onClick={onEdit}>{t("st.editComment")}</button>
      <button type="button" className={styles.link} onClick={() => void remove(c)}>{t("st.deleteComment")}</button>
    </div>
  );
}

function EditBox({ text, setText, onCancel, onSave }: {
  text: string; setText: (v: string) => void; onCancel: () => void; onSave: () => void;
}) {
  const { t } = useT();
  return (
    <div className={styles.inlineForm}>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={4000} aria-label={t("st.editComment")} />
      <div className={styles.tlBtns}>
        <button type="button" className={styles.link} onClick={onCancel}>{t("st.cancel")}</button>
        <button type="button" className={styles.link} disabled={!text.trim()} onClick={onSave}>{t("st.save")}</button>
      </div>
    </div>
  );
}

export function CommentsPanel({ ctx, rev, findings, findingId, compact, onSelect }: {
  ctx: Ctx; rev: number; findings: Finding[]; findingId?: string; compact?: boolean; onSelect?: (id: string) => void;
}) {
  const { t } = useT();
  const [items, setItems] = useState<Comment[] | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data } = await api.GET("/v1/notebooks/{notebook_id}/reviews/{review_id}/comments", { params: { path: ctx.path } });
    setItems(data?.items ?? []);
  }, [ctx.path]);
  useEffect(() => { void load(); }, [load, rev]);
  const list = (items ?? []).filter((c) => !findingId || c.finding_id === findingId);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    const { error } = await api.POST("/v1/notebooks/{notebook_id}/reviews/{review_id}/comments", {
      params: { path: ctx.path }, body: { body, finding_id: findingId ?? null },
    });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setBody("");
    void load();
  }
  async function patch(c: Comment, change: { resolved?: boolean; body?: string }): Promise<boolean> {
    const { error } = await api.PATCH("/v1/notebooks/{notebook_id}/reviews/{review_id}/comments/{comment_id}", {
      params: { path: { ...ctx.path, comment_id: c.id } }, body: change,
    });
    if (error) { setErr(errorText(error)); return false; }
    void load();
    return true;
  }
  async function remove(c: Comment) {
    const { error } = await api.DELETE("/v1/notebooks/{notebook_id}/reviews/{review_id}/comments/{comment_id}", {
      params: { path: { ...ctx.path, comment_id: c.id } },
    });
    if (error) return setErr(errorText(error));
    void load();
  }
  return (
    <div className={compact ? undefined : styles.pad} data-testid={compact ? "finding-comments" : "studio-comments"}>
      {items && list.length === 0 && !compact && <p className="muted">{t("st.noComments")}</p>}
      <ul className={styles.comments}>
        {list.map((c) => (
          <CommentItem key={c.id} c={c} findings={findings} showWhere={!findingId} onSelect={onSelect}
            patch={patch} remove={remove} />
        ))}
      </ul>
      <form className={styles.commentForm} onSubmit={send}>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("st.commentPh")} rows={2}
          maxLength={4000} aria-label={t("st.commentPh")} data-testid="comment-body" />
        <button type="submit" className="btn btn-quiet" disabled={busy || !body.trim()} aria-busy={busy} data-testid="comment-send">
          {t("st.send")}
        </button>
      </form>
      <ErrorLine text={err} />
    </div>
  );
}

/** Who decided, edited, commented, restored or exported what, newest first. */
export function ActivityPanel({ ctx, rev, findings }: { ctx: Ctx; rev: number; findings: Finding[] }) {
  const { t, tag } = useT();
  const [items, setItems] = useState<Event[] | null>(null);
  useEffect(() => {
    void api.GET("/v1/notebooks/{notebook_id}/reviews/{review_id}/events", { params: { path: ctx.path } })
      .then(({ data }) => setItems(data?.items ?? []));
  }, [ctx.path, rev]);
  const byId = new Map(findings.map((f) => [f.id, f]));
  return (
    <div className={styles.pad} data-testid="studio-activity">
      {items && items.length === 0 && <p className="muted">{t("st.noActivity")}</p>}
      <ol className={styles.timeline}>
        {items?.map((e) => (
          <li key={e.id} data-testid="event" data-action={e.action}>
            <span className="muted">{when(e.created_at, tag)}</span>
            <p data-content>{eventText(e, t, byId)}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

type EvFmt = (who: string, d: Record<string, unknown>, e: Event, t: T, byId: Map<string, Finding>) => string;
const EVENTS: Record<string, EvFmt> = {
  decision: (who, d, e, t, byId) => {
    const f = e.finding_id ? byId.get(e.finding_id) : undefined;
    const status = t(statusKey((d.new as Finding["decision"] | undefined) ?? "open"));
    return t("st.ev.decision", { who, path: f ? findingLabel(f, t) : "—", status });
  },
  undo: (who, d, e, t, byId) => {
    const f = e.finding_id ? byId.get(e.finding_id) : undefined;
    const status = t(statusKey((d.new as Finding["decision"] | undefined) ?? "open"));
    return t("st.ev.undo", { who, path: f ? findingLabel(f, t) : "—", status });
  },
  comment_resolved: (who, d, _e, t) => t(d.new ? "st.ev.commentResolved" : "st.ev.commentReopened", { who }),
  bookmark: (who, _d, e, t, byId) => {
    const f = e.finding_id ? byId.get(e.finding_id) : undefined;
    return t("st.ev.bookmark", { who, path: f ? findingLabel(f, t) : "—" });
  },
  bulk: (who, d, _e, t) => t("st.ev.bulk", { who, n: Number(d.count ?? 0) }),
  comment: (who, _d, _e, t) => t("st.ev.comment", { who }),
  restore: (who, d, _e, t) => t("st.ev.restore", { who, n: Number(d.version ?? 0) }),
  version: (who, d, _e, t) => t("st.ev.version", { who, n: Number(d.version ?? 0) }),
  export: (who, d, _e, t) => t("st.ev.export", { who, format: String(d.format ?? "").toUpperCase() }),
  type: (who, _d, _e, t) => t("st.ev.type", { who }),
};

function eventText(e: Event, t: T, byId: Map<string, Finding>): string {
  const fmt = EVENTS[e.action] ?? EVENTS.type!;
  return fmt(e.actor ?? t("st.someone"), e.detail as Record<string, unknown>, e, t, byId);
}
