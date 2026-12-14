"use client";

/** Last resort when the root layout itself fails: no app CSS or fonts are loaded, so styles are inline. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="ru">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#f3f6f9", color: "#15233f" }}>
        <main style={{ maxWidth: 520, margin: "0 auto", padding: "96px 24px", textAlign: "center" }}>
          <h1 style={{ fontSize: 28, margin: "0 0 12px" }}>ZanNote временно недоступен</h1>
          <p style={{ color: "#5a6b7d", lineHeight: 1.5 }}>Мы уже знаем о сбое. Обновите страницу через минуту.</p>
          <p style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 24 }}>
            <button type="button" onClick={reset}
              style={{ font: "600 16px system-ui", padding: "12px 20px", borderRadius: 12, border: 0, background: "#16302a", color: "#fff", cursor: "pointer" }}>
              Обновить
            </button>
            <a href="mailto:support@zannote.kz" style={{ alignSelf: "center", color: "#16302a" }}>support@zannote.kz</a>
          </p>
        </main>
      </body>
    </html>
  );
}
