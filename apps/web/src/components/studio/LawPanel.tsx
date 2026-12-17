"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, errorText, type Citation } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { copyText as copy } from "@/lib/toast";
import { ErrorLine } from "@/components/ErrorLine";
import styles from "./Studio.module.css";
import { fmtDate } from "@/lib/i18n/format";

type Context = components["schemas"]["ChunkContextOut"];
type Fragment = components["schemas"]["ContextFragment"];

export function formatDate(iso: string, tag: string): string {
  return fmtDate(tag, iso.length === 10 ? `${iso}T00:00:00` : iso, { day: "numeric", month: "long", year: "numeric" });
}

/**
 * The cited provision inside its whole article (#364), from the notebook's own stored text: the
 * cited paragraph is marked and scrolled into view inside the panel (the contract keeps its own
 * scroll position), with where the text comes from and what is known about the act.
 */
export function LawPanel({ notebookId, citation, onClose, signedOn }: {
  notebookId: string; citation: Citation; onClose: () => void;
  /** #398: the contract's own date, to say when a cited article changed after it */
  signedOn?: string | null;
}) {
  const { t } = useT();
  const [ctx, setCtx] = useState<Context | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    let live = true;
    setCtx(null);
    setErr(null);
    void api.GET("/v1/notebooks/{notebook_id}/chunks/{chunk_id}/context", {
      params: { path: { notebook_id: notebookId, chunk_id: citation.chunk_id } },
    }).then(({ data, error }) => { if (!live) return; if (data) setCtx(data); else setErr(errorText(error)); });
    return () => { live = false; };
  }, [notebookId, citation.chunk_id]);
  // scroll only the panel's own box, so the page and the contract stay where the reader left them
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLElement>("[data-cited='true']");
    if (!el || !box.current) return;
    box.current.scrollTop = Math.max(0, el.offsetTop - box.current.offsetTop - 12);
    // bring the panel itself on screen in the inspector column ("nearest": no jump if visible)
    panel.current?.scrollIntoView({ block: "nearest" });
  }, [ctx, open]);
  return (
    <section ref={panel} className={styles.law} aria-label={t("lp.title")} data-testid="studio-source" data-open={open}>
      <header className={styles.lawHead}>
        <button type="button" className={styles.lawToggle} onClick={() => setOpen(!open)} aria-expanded={open}
          title={t(open ? "lp.collapse" : "lp.expand")} data-testid="law-toggle">
          <span aria-hidden="true">{open ? "▾" : "▸"}</span> {t("lp.title")}
        </button>
        <span className={styles.lawPath} data-content>{citation.path}</span>
        <button type="button" className={styles.iconBtn} onClick={onClose} aria-label={t("lp.close")} title={t("lp.close")}
          data-testid="law-close">✕</button>
      </header>
      {open && (
        <>
          <p className={styles.lawSource} data-content>{citation.source_title}</p>
          {err && <ErrorLine text={err} />}
          {!ctx && !err && <p className="muted">{t("lp.loading")}</p>}
          {ctx && (
            <>
              <div ref={box} className={styles.lawText} data-testid="law-article" tabIndex={0} aria-label={ctx.article}>
                <p className={styles.lawArticle} data-content>{ctx.article}</p>
                {ctx.fragments.map((f) => <Frag key={f.id} f={f} signedOn={signedOn} />)}
              </div>
              <p className={styles.verified} data-testid="law-verified">✓ {t("lp.verified")}</p>
              <Provenance ctx={ctx} />
              <Tools ctx={ctx} citation={citation} />
            </>
          )}
        </>
      )}
    </section>
  );
}

function Frag({ f, signedOn }: { f: Fragment; signedOn?: string | null }) {
  const { t, tag } = useT();
  return (
    <div className={styles.lawFrag} data-cited={f.cited} data-repealed={f.repealed || undefined}
      data-testid={f.cited ? "law-cited" : "law-fragment"}>
      {f.cited && <span className={styles.lawCitedTag}>{t("lp.cited")}</span>}
      <p data-content>{f.text}</p>
      {f.repealed && <p className={styles.repealedNote} data-testid="source-repealed">{t("st.sourceRepealed")}</p>}
      {f.amended_on && <p className={styles.small}>{t("st.sourceAmended", { date: formatDate(f.amended_on, tag) })}</p>}
      <AmendedAfter amended={f.amended_on} signed={signedOn} />
    </div>
  );
}

/** #398: an article amended after the contract's date; we never show a past wording we lack. */
function AmendedAfter({ amended, signed }: { amended?: string | null; signed?: string | null }) {
  const { t, tag } = useT();
  if (!amended || !signed || amended <= signed) return null;
  return <p className={styles.repealedNote} data-testid="amended-after-signing">{t("st.amendedAfter", { signed: formatDate(signed, tag) })}</p>;
}

/** Where the text comes from. Import dates are named as such and never shown as the effective date. */
function Provenance({ ctx }: { ctx: Context }) {
  const { t, tag } = useT();
  const law = ctx.law;
  return (
    <dl className={styles.lawMeta} data-testid="law-provenance">
      <dt>{t("lp.provenance")}</dt>
      {law ? (
        <>
          <dd data-testid="law-status">{t("lp.status", { status: t(`law.status.${law.meta.legal_status}` as Key) })}</dd>
          <dd>{law.meta.effective_on ? t("lp.effective", { date: formatDate(law.meta.effective_on, tag) }) : t("lp.effectiveUnknown")}</dd>
          {law.meta.synced_at && <dd>{t("lp.synced", { date: formatDate(law.meta.synced_at, tag) })}</dd>}
          <dd>{t("lp.addedNb", { date: formatDate(ctx.added_at, tag) })}</dd>
          <dd>{law.meta.meta_checked_at ? t("lp.checked", { date: formatDate(law.meta.meta_checked_at, tag) }) : t("lp.notChecked")}</dd>
          {!law.meta.versions && <dd className={styles.small} data-testid="law-current-only">{t("law.currentOnly")}</dd>}
        </>
      ) : (
        <>
          <dd>{t("lp.addedNb", { date: formatDate(ctx.added_at, tag) })}</dd>
          <dd>{t("lp.userDoc")}</dd>
        </>
      )}
      <dd className={styles.small}>{t("lp.notEffective")}</dd>
    </dl>
  );
}

function Tools({ ctx, citation }: { ctx: Context; citation: Citation }) {
  const { t } = useT();
  const cited = ctx.fragments.find((f) => f.cited);
  const official = ctx.law?.url || (ctx.source_uri?.startsWith("https://adilet.zan.kz/") ? ctx.source_uri : null);
  return (
    <div className={styles.tlBtns}>
      <button type="button" className={styles.link} onClick={() => void copy(`${citation.source_title}, ${citation.path}`, t("st.copied"))}
        data-testid="source-copy-cite">{t("st.copyCitation")}</button>
      {cited && <button type="button" className={styles.link} onClick={() => void copy(cited.text, t("st.copied"))}>{t("st.copyText")}</button>}
      {ctx.law && <Link href={`/library/${ctx.law.slug}`} data-testid="law-library">{t("lp.openLibrary")}</Link>}
      {official && <a href={official} target="_blank" rel="noreferrer noopener">{t("st.sourceOpen")} ↗</a>}
    </div>
  );
}
