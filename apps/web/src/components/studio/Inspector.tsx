"use client";

import { useMemo, useState } from "react";
import { api, errorText, type Answer, type Citation, type Finding } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import type { Key, T } from "@/lib/i18n/core";
import { diffWords } from "@/lib/redline";
import { related, sevOf } from "@/lib/studio";
import { toast } from "@/lib/toast";
import { shortTitle, splitQuote } from "@/lib/text";
import { ErrorLine } from "@/components/ErrorLine";
import { LawPanel } from "./LawPanel";
import { ReviewBar } from "./ReviewBar";
import { findingLabel } from "./NavList";
import { CommentsPanel } from "./Panels";
import { statusKey, type Ctx } from "./Studio";
import styles from "./Studio.module.css";

const VERDICT: Record<Finding["verdict"], Key> = {
  conflict: "rv.conflict", compliant: "rv.compliant", not_covered: "rv.notCovered", unchecked: "rv.unchecked",
};
const CLAUSE_NO = /^\s*\d+(\.\d+)*\.?\s*/;

/** The right panel: everything known about one finding, and what the user can do with it. */
export function Inspector({ ctx, f }: { ctx: Ctx; f: Finding | null }) {
  const { t } = useT();
  const [source, setSource] = useState<Citation | null>(null);
  // #404: the law opens from the header bar too; the panel scrolls itself, the contract stays put
  const openSource = (c: Citation) => {
    setSource(c);
    requestAnimationFrame(() => document.querySelector('[data-testid="studio-source"]')?.scrollIntoView({ block: "nearest" }));
  };
  const closeSource = () => {
    setSource(null);
    requestAnimationFrame(() => document.querySelector('[data-testid="studio-inspector"]')?.scrollIntoView({ block: "nearest" }));
  };
  if (!f) return <p className={`muted ${styles.pad}`} data-testid="studio-pick">{t("st.pick")}</p>;
  return (
    <div className={styles.inspector} data-testid="studio-inspector" data-finding-id={f.id} data-verdict={f.verdict}>
      <Head ctx={ctx} f={f} />
      <ClauseText f={f} />
      <Why f={f} source={source} onCite={openSource} />
      {source && <LawPanel notebookId={ctx.notebookId} citation={source} onClose={closeSource} signedOn={ctx.review.signed_on} />}
      <Calculations f={f} />
      <TextBlock title={t("st.consequences")} text={f.consequences} />
      <TextBlock title={t("st.needsInfo")} text={f.needs_info} />
      <Wording f={f} />
      <Alternatives ctx={ctx} f={f} />
      <Status f={f} />
      <Related ctx={ctx} f={f} />
      <AskAI ctx={ctx} f={f} onCite={setSource} />
      <Block title={t("st.tabComments")} id="finding-comments">
        <CommentsPanel ctx={ctx} rev={0} findings={[f]} findingId={f.id} compact />
      </Block>
      <ReviewBar ctx={ctx} f={f} onSource={openSource} />
    </div>
  );
}

function Head({ ctx, f }: { ctx: Ctx; f: Finding }) {
  const { t } = useT();
  const sev = sevOf(f);
  const missing = f.kind === "missing";
  const mark = t(f.bookmarked ? "st.unbookmark" : "st.bookmark");
  return (
    <header className={styles.inHead}>
      <div className={styles.inTitle}>
        <h2 data-content={missing ? undefined : true}>{findingLabel(f, t)}</h2>
        {ctx.canEdit && (
          <button type="button" className={styles.iconBtn} aria-pressed={!!f.bookmarked} aria-label={mark} title={mark}
            onClick={() => void ctx.decide(f, { bookmarked: !f.bookmarked }, false)} data-testid="studio-bookmark">
            {f.bookmarked ? "🔖" : "☆"}
          </button>
        )}
      </div>
      <div className={styles.tags}>
        <span className={styles.sevTag} data-sev={sev} data-testid="in-severity">{t(`st.sev.${sev}` as Key)}</span>
        <span className={styles.tag}>{missing ? t("st.cat.missing") : t(VERDICT[f.verdict])}</span>
        {f.category && !missing && <span className={styles.tag}>{t(`st.cat.${f.category}` as Key)}</span>}
        {f.confidence && <span className={styles.tag}>{t(`st.conf.${f.confidence}` as Key)}</span>}
      </div>
    </header>
  );
}

function ClauseText({ f }: { f: Finding }) {
  const { t } = useT();
  if (f.kind === "missing") return <p className={styles.lead}>{t("st.missingWhy")}</p>;
  return (
    <blockquote className={styles.clause} data-content>
      {splitQuote(f.clause_text.replace(CLAUSE_NO, ""), f.quote).map((s, i) =>
        s.hit ? <mark key={i} className={styles.breach}>{s.text}</mark> : <span key={i}>{s.text}</span>)}
    </blockquote>
  );
}

function Why({ f, source, onCite }: { f: Finding; source: Citation | null; onCite: (c: Citation) => void }) {
  const { t } = useT();
  if (f.explanation.length === 0) return null;
  return (
    <Block title={t("st.why")}>
      <p data-content>
        {f.explanation.map((s, i) => (
          <span key={i}>{s.text}{" "}
            {s.citations.map((c) => (
              <button key={c.chunk_id} type="button" className="cite" data-testid="studio-cite"
                aria-pressed={source?.chunk_id === c.chunk_id} onClick={() => onCite(c)} title={c.snippet}>
                {shortTitle(c.source_title)}, {c.path.split(" > ").slice(-2).join(", ")}
              </button>
            ))}{" "}
          </span>
        ))}
      </p>
    </Block>
  );
}

function TextBlock({ title, text }: { title: string; text?: string | null }) {
  if (!text) return null;
  return <Block title={title}><p data-content>{text}</p></Block>;
}

function Block({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section className={styles.block} id={id}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function num(n: number | null | undefined): string {
  return n === null || n === undefined ? "" : String(Math.round(n * 100) / 100).replace(".", ",");
}

/** The arithmetic behind a finding, as the API computed it: expression, limit and difference. */
type Calc = NonNullable<Finding["calculations"]>[number];

function breaks(c: Calc): boolean {
  return c.ok === false || (c.key === "weekly_hours" && (c.diff ?? 0) > 0);
}

function CalcItem({ c }: { c: Calc }) {
  const { t } = useT();
  const hasLimit = c.limit !== null && c.limit !== undefined;
  const showDiff = c.key === "weekly_hours" && c.diff !== null && c.diff !== undefined;
  return (
    <li data-ok={breaks(c) ? "no" : undefined}>
      <code>{c.expr}</code>
      {hasLimit && (
        <span className="muted">
          {" · "}{t("st.calcLimit", { op: c.limit_kind === "min" ? "≥" : "≤", limit: num(c.limit) })}
          {showDiff && <> · {t("st.calcDiff", { diff: num(c.diff) })}</>}
        </span>
      )}
    </li>
  );
}

function Calculations({ f }: { f: Finding }) {
  const { t } = useT();
  const calcs = f.calculations ?? [];
  if (calcs.length === 0) return null;
  return (
    <Block title={t("st.calc")}>
      <ul className={styles.calcs} data-testid="studio-calcs">
        {calcs.map((c, i) => <CalcItem key={i} c={c} />)}
      </ul>
      <p className={styles.small}>{t("st.calcNote")}</p>
    </Block>
  );
}

/** The suggested wording as a redline against the clause, or the user's own wording. */
function Wording({ f }: { f: Finding }) {
  const { t } = useT();
  const own = f.decision === "edited" && f.edited_text;
  const text = own ? f.edited_text! : f.suggestion;
  const segs = useMemo(() => (text && f.kind !== "missing" ? diffWords(f.clause_text.replace(CLAUSE_NO, ""), text.replace(CLAUSE_NO, "")) : null), [text, f]);
  if (!text) return null;
  return (
    <Block title={own ? t("st.yourWording") : t("st.suggestion")}>
      <p className={styles.wording} data-content data-testid="studio-suggestion">
        {segs ? segs.map((s, i) => s.kind === "same" ? <span key={i}>{s.text}</span>
          : s.kind === "add" ? <ins key={i}>{s.text}</ins> : <del key={i}>{s.text}</del>) : text}
      </p>
      {/\[[^\]]+\]/.test(text) && <p className={styles.small}>{t("st.placeholdersNote")}</p>}
      <button type="button" className={styles.link} onClick={() => void copy(text, t("st.copied"))} data-testid="studio-copy-suggestion">
        {t("st.copy")}
      </button>
    </Block>
  );
}

async function copy(text: string, done: string): Promise<void> {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { /* clipboard blocked: nothing to do */ }
}

/** Other acceptable wordings the model offered; one click makes it your wording. */
function Alternatives({ ctx, f }: { ctx: Ctx; f: Finding }) {
  const { t } = useT();
  const alts = f.alternatives ?? [];
  if (alts.length === 0) return null;
  return (
    <Block title={t("st.alternatives")}>
      <ol className={styles.alts} data-testid="studio-alternatives">
        {alts.map((a, i) => (
          <li key={i}>
            <p className={styles.wording} data-content>{a}</p>
            <div className={styles.tlBtns}>
              {ctx.canEdit && (
                <button type="button" className={styles.link} onClick={() => void ctx.decide(f, { decision: "edited", edited_text: a })}>
                  {t("st.useAlt")}
                </button>
              )}
              <button type="button" className={styles.link} onClick={() => void copy(a, t("st.copied"))}>{t("st.copy")}</button>
            </div>
          </li>
        ))}
      </ol>
    </Block>
  );
}

function Related({ ctx, f }: { ctx: Ctx; f: Finding }) {
  const { t } = useT();
  const items = related(f, ctx.findings);
  if (items.length === 0) return null;
  return (
    <Block title={t("st.related")}>
      <ul className={styles.relatedList} data-testid="studio-related">
        {items.map((x) => (
          <li key={x.id}>
            <button type="button" className={styles.link} onClick={() => ctx.select(x.id)}>
              {findingLabel(x, t)} · {t(`st.sev.${sevOf(x)}` as Key)}
            </button>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function Status({ f }: { f: Finding }) {
  const { t } = useT();
  if (f.decision === "open" && !f.note) return null;
  return (
    <div className={styles.status} data-decision={f.decision} data-testid="studio-status-line">
      {f.decision !== "open" && <strong>{t(statusKey(f.decision))}</strong>}
      {f.decision === "dismissed" && f.reject_reason && <span data-content> · {t("st.rejectedWhy", { reason: f.reject_reason })}</span>}
      {f.note && <p data-content>{t("st.noteLabel")}: {f.note}</p>}
    </div>
  );
}

const ASKS = ["why", "exceptions", "simple", "balanced", "negotiate", "missing"] as const;
type Ask = (typeof ASKS)[number];

/** Grounded questions about this clause; answers are saved in the notebook and can become a comment. */
function AskAI({ ctx, f, onCite }: { ctx: Ctx; f: Finding; onCite: (c: Citation) => void }) {
  const { t } = useT();
  const [busy, setBusy] = useState<Ask | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!ctx.canEdit) return null;
  async function ask(kind: Ask) {
    setBusy(kind);
    setErr(null);
    const { data, error } = await api.POST("/v1/notebooks/{notebook_id}/questions", {
      params: { path: { notebook_id: ctx.notebookId } }, body: { text: askText(f, t, kind) },
    });
    setBusy(null);
    if (error) return setErr(errorText(error));
    setAnswer(data);
  }
  return (
    <section className={styles.block} data-print="hide">
      <h3>{t("st.ask")}</h3>
      <div className={styles.askChips}>
        {ASKS.map((k) => (
          <button key={k} type="button" className={styles.chip} onClick={() => void ask(k)} disabled={busy !== null}
            aria-busy={busy === k} data-testid={k === "why" ? "studio-ask" : `studio-ask-${k}`}>
            {busy === k ? t("st.asking") : t(`st.askKind.${k}` as Key)}
          </button>
        ))}
      </div>
      <ErrorLine text={err} />
      {answer && <AnswerBox ctx={ctx} f={f} answer={answer} onCite={onCite} />}
    </section>
  );
}

function AnswerBox({ ctx, f, answer, onCite }: { ctx: Ctx; f: Finding; answer: Answer; onCite: (c: Citation) => void }) {
  const { t } = useT();
  const [saved, setSaved] = useState(false);
  const text = answer.sentences.map((s) => s.text).join(" ");
  async function toComment() {
    const { error } = await ctx.track(api.POST("/v1/notebooks/{notebook_id}/reviews/{review_id}/comments", {
      params: { path: ctx.path }, body: { body: `${t("st.aiSays")}: ${text}`.slice(0, 4000), finding_id: f.id },
    }));
    if (error) return toast(errorText(error));
    setSaved(true);
    ctx.bump();
    toast(t("st.savedAsComment"));
  }
  return (
    <div className={styles.answer} data-testid="studio-answer">
      {answer.status !== "ok" ? <p className="muted">{t("st.askInsufficient")}</p> : (
        <p data-content>
          {answer.sentences.map((s, i) => (
            <span key={i}>{s.text}{" "}
              {s.citations.map((c) => (
                <button key={c.chunk_id} type="button" className="cite" onClick={() => onCite(c)}>
                  {shortTitle(c.source_title)}, {c.path.split(" > ").slice(-2).join(", ")}
                </button>
              ))}{" "}
            </span>
          ))}
        </p>
      )}
      <p className={styles.small}>{t("st.askSaved")}</p>
      {answer.status === "ok" && (
        <div className={styles.tlBtns}>
          <button type="button" className={styles.link} onClick={() => void toComment()} disabled={saved} data-testid="studio-answer-comment">
            {saved ? t("st.savedAsComment") : t("st.saveAsComment")}
          </button>
          <button type="button" className={styles.link} onClick={() => void copy(text, t("st.copied"))}>{t("st.copy")}</button>
        </div>
      )}
    </div>
  );
}

function askText(f: Finding, t: T, kind: Ask): string {
  const clause = f.kind === "missing" ? findingLabel(f, t) : f.clause_text.replace(CLAUSE_NO, "");
  return t(`st.askQ.${kind}` as Key, { clause: clause.slice(0, 1500) });
}
