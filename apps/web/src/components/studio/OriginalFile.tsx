"use client";

import { useEffect, useState } from "react";
import { API_URL } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import { download } from "./Toolbar";
import type { Ctx } from "./Studio";
import styles from "./Studio.module.css";

/**
 * The uploaded file as it was. A PDF is shown by the browser's own viewer (pages, zoom, search,
 * text selection); the bytes come through the session-checked API, never a public URL.
 */
export function OriginalFile({ ctx }: { ctx: Ctx }) {
  const { t } = useT();
  const r = ctx.review;
  const path = `/v1/notebooks/${ctx.notebookId}/sources/${r.source_id}/file`;
  const pdf = r.has_file && r.source_kind === "pdf";
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!pdf) return;
    let live = true;
    let made: string | null = null;
    void fetch(`${API_URL}${path}`, { credentials: "include" })
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(String(res.status)))))
      .then((b) => { if (!live) return; made = URL.createObjectURL(new Blob([b], { type: "application/pdf" })); setUrl(made); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [pdf, path]);
  if (!r.has_file) return <p className="muted" data-testid="studio-original-none">{t("st.originalNone")}</p>;
  const get = (
    <button type="button" className="btn btn-quiet" data-testid="studio-original-download"
      onClick={() => void download(path, t("st.exportFailed"))}>{t("st.exportOriginal")}</button>
  );
  if (!pdf) return <div className={styles.originalBox}><p className="muted">{t("st.originalDocx")}</p>{get}</div>;
  if (failed) return <div className={styles.originalBox}><p className="muted">{t("st.originalFailed")}</p>{get}</div>;
  return (
    <div className={styles.originalBox}>
      {url ? <iframe className={styles.pdfFrame} src={url} title={t("st.viewOriginal")} data-testid="studio-pdf" />
        : <p className="muted">{t("st.loading")}</p>}
      {get}
    </div>
  );
}
