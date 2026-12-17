"use client";

import { useEffect, useRef, useState } from "react";
import { API_URL, api, errorText } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";
import { useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import { download } from "./Toolbar";
import type { Ctx } from "./Studio";
import styles from "./Studio.module.css";

type Preview = components["schemas"]["DocxPreviewOut"];
type Block = components["schemas"]["PreviewBlock"];

/**
 * The uploaded file as it was. A PDF is shown by the browser's own viewer; a DOCX as structured
 * blocks drawn here (no HTML from the file). The bytes come through the session-checked API.
 * Documents added before originals were kept can get their file back with «Upload the original».
 */
export function OriginalFile({ ctx }: { ctx: Ctx }) {
  const { t } = useT();
  const r = ctx.review;
  const path = `/v1/notebooks/${ctx.notebookId}/sources/${r.source_id}/file`;
  if (!r.has_file) return <Reupload ctx={ctx} />;
  const get = (
    <button type="button" className="btn btn-quiet" data-testid="studio-original-download"
      onClick={() => void download(path, t("st.exportFailed"))}>{t("st.exportOriginal")}</button>
  );
  if (r.source_kind === "pdf") return <PdfFrame path={path} get={get} />;
  return <DocxPreview ctx={ctx} get={get} />;
}

function PdfFrame({ path, get }: { path: string; get: React.ReactNode }) {
  const { t } = useT();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    let made: string | null = null;
    void fetch(`${API_URL}${path}`, { credentials: "include" })
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(String(res.status)))))
      .then((b) => { if (!live) return; made = URL.createObjectURL(new Blob([b], { type: "application/pdf" })); setUrl(made); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [path]);
  if (failed) return <div className={styles.originalBox}><p className="muted">{t("st.originalFailed")}</p>{get}</div>;
  return (
    <div className={styles.originalBox}>
      {url ? <iframe className={styles.pdfFrame} src={url} title={t("st.viewOriginal")} data-testid="studio-pdf" />
        : <p className="muted">{t("st.loading")}</p>}
      {get}
    </div>
  );
}

function DocxPreview({ ctx, get }: { ctx: Ctx; get: React.ReactNode }) {
  const { t } = useT();
  const [data, setData] = useState<Preview | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void api.GET("/v1/notebooks/{notebook_id}/sources/{source_id}/preview", {
      params: { path: { notebook_id: ctx.notebookId, source_id: ctx.review.source_id } },
    }).then(({ data: d }) => (d ? setData(d) : setFailed(true)));
  }, [ctx.notebookId, ctx.review.source_id]);
  if (failed) return <div className={styles.originalBox}><p className="muted">{t("st.originalFailed")}</p>{get}</div>;
  if (!data) return <p className="muted">{t("st.loading")}</p>;
  return (
    <div className={styles.originalBox}>
      <p className={styles.small} data-testid="docx-limits">{t("st.docxLimits")}</p>
      <article className={styles.docx} data-testid="docx-preview" data-content>
        {data.blocks.map((b, i) => <DocxBlock key={i} b={b} />)}
      </article>
      {data.truncated && <p className="muted">{t("st.docxTruncated")}</p>}
      {get}
    </div>
  );
}

function Runs({ b }: { b: Block }) {
  return (
    <>
      {(b.runs ?? []).map((r, i) => {
        let el: React.ReactNode = r.text;
        if (r.b) el = <strong>{el}</strong>;
        if (r.i) el = <em>{el}</em>;
        if (r.u) el = <u>{el}</u>;
        return <span key={i}>{el}</span>;
      })}
    </>
  );
}

function DocxBlock({ b }: { b: Block }) {
  if (b.kind === "heading") {
    const H = (`h${Math.min(6, Math.max(2, (b.level ?? 1) + 1))}`) as "h2";
    return <H><Runs b={b} /></H>;
  }
  if (b.kind === "list") {
    return (
      <p className={styles.docxItem} style={{ marginInlineStart: `${1.2 + (b.level ?? 0) * 1.4}em` }} data-ordered={b.ordered || undefined}>
        <span aria-hidden>{b.ordered ? "▸" : "•"} </span><Runs b={b} />
      </p>
    );
  }
  if (b.kind === "table") {
    return (
      <div className={styles.docxTableWrap}>
        <table className={styles.docxTable}>
          <tbody>{(b.rows ?? []).map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
    );
  }
  return <p><Runs b={b} /></p>;
}

/** Attach the original file to an older document; the server checks that its text is the same. */
function Reupload({ ctx }: { ctx: Ctx }) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function send(file: File) {
    setBusy(true);
    setErr(null);
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${API_URL}/v1/notebooks/${ctx.notebookId}/sources/${ctx.review.source_id}/file`, {
      method: "PUT", body: form, credentials: "include",
    }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) {
      const body = res ? await res.json().catch(() => null) : null;
      return setErr(errorText(body ?? { detail: "network_error" }));
    }
    toast(t("st.reuploaded"));
    await ctx.reload();
  }
  return (
    <div className={styles.originalBox} data-testid="studio-original-none">
      <p className="muted">{t("st.originalNone")}</p>
      {ctx.canEdit && (
        <>
          <p className={styles.small}>{t("st.reuploadNote")}</p>
          <input ref={input} type="file" accept=".pdf,.docx" hidden data-testid="reupload-input"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void send(f); e.target.value = ""; }} />
          <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()} data-testid="reupload">
            {busy ? t("st.saving") : t("st.reupload")}
          </button>
          {err && <p role="alert" className={styles.small} data-testid="reupload-error">{err}</p>}
        </>
      )}
    </div>
  );
}
