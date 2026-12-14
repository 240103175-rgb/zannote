"use client";

import Link from "next/link";
import { useEffect } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import doc from "./doc.module.css";

/** A render error anywhere below the root layout: say so plainly, offer a retry and a way home. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // the digest matches the server log line; the message may hold document text, so it stays out
    console.error("render_error", error.digest ?? error.name);
  }, [error]);
  return (
    <>
      <SiteHeader />
      <main id="main" className={`wrap ${doc.notFound}`}>
        <p className={doc.code} aria-hidden="true">Упс</p>
        <h1>Что-то пошло не так</h1>
        <p className="muted">
          Страница не загрузилась. Ваши блокноты и документы в порядке — попробуйте ещё раз.
          {error.digest && <><br />Код ошибки: <code>{error.digest}</code></>}
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
          <button type="button" className="btn" onClick={reset} data-testid="error-retry">Попробовать снова</button>
          <Link href="/" className="btn btn-quiet">На главную</Link>
        </div>
        <p className="muted" style={{ fontSize: "var(--t-sm)" }}>
          Повторяется? Напишите на <a href="mailto:support@zannote.kz">support@zannote.kz</a>.
        </p>
      </main>
    </>
  );
}
