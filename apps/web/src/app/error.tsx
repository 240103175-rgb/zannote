"use client";

import Link from "next/link";
import { useEffect } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import doc from "./doc.module.css";
import { useT } from "@/lib/i18n/client";

/** A render error anywhere below the root layout: say so plainly, offer a retry and a way home. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useT();
  useEffect(() => {
    // the digest matches the server log line; the message may hold document text, so it stays out
    console.error("render_error", error.digest ?? error.name);
  }, [error]);
  return (
    <>
      <SiteHeader />
      <main id="main" className={`wrap ${doc.notFound}`}>
        <p className={doc.code} aria-hidden="true">{t("err.oops")}</p>
        <h1>{t("err.title")}</h1>
        <p className="muted">
          {t("err.text")}
          {error.digest && <><br />{t("err.code")} <code>{error.digest}</code></>}
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
          <button type="button" className="btn" onClick={reset} data-testid="error-retry">{t("err.retry")}</button>
          <Link href="/" className="btn btn-quiet">{t("nf.home")}</Link>
        </div>
        <p className="muted" style={{ fontSize: "var(--t-sm)" }}>
          {t("err.repeat")} <a href="mailto:support@zannote.kz">support@zannote.kz</a>.
        </p>
      </main>
    </>
  );
}
