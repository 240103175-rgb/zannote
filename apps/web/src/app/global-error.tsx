"use client";

import { LANG_COOKIE, makeT, pickLang } from "@/lib/i18n/core";

/** Last resort when the root layout itself fails: no app CSS or fonts are loaded, so styles are inline. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const lang = pickLang(typeof document === "undefined" ? undefined
    : document.cookie.split("; ").find((c) => c.startsWith(`${LANG_COOKIE}=`))?.split("=")[1]);
  const t = makeT(lang);
  return (
    <html lang={lang}>
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#f3f6f9", color: "#15233f" }}>
        <main style={{ maxWidth: 520, margin: "0 auto", padding: "96px 24px", textAlign: "center" }}>
          <h1 style={{ fontSize: 28, margin: "0 0 12px" }}>{t("ge.title")}</h1>
          <p style={{ color: "#5a6b7d", lineHeight: 1.5 }}>{t("ge.text")}</p>
          <p style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 24 }}>
            <button type="button" onClick={reset}
              style={{ font: "600 16px system-ui", padding: "12px 20px", borderRadius: 12, border: 0, background: "#103b2c", color: "#fff", cursor: "pointer" }}>
              {t("ge.reload")}
            </button>
            <a href="mailto:support@zannote.kz" style={{ alignSelf: "center", color: "#103b2c" }}>support@zannote.kz</a>
          </p>
        </main>
      </body>
    </html>
  );
}
