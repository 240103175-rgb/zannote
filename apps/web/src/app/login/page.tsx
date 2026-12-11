"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { API_URL, api, errorText } from "@/lib/api/client";
import styles from "../app/app.module.css";

const DEV_LOGIN = process.env.NEXT_PUBLIC_DEV_LOGIN === "true";

export default function Login() {
  const [email, setEmail] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function devLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); // paint feedback immediately (INP), then navigate client-side
    const { error } = await api.POST("/v1/auth/dev-login", { body: { email, display_name: email } });
    if (error) {
      setErr(errorText(error));
      setBusy(false);
    } else router.push("/app");
  }

  return (
    <>
      <SiteHeader />
      <main className={`wrap ${styles.narrow}`}>
        <h1>Вход в ZanNote</h1>
        <p className="muted">Используйте рабочий Google-аккаунт. Пароль мы не храним.</p>
        <a className="btn" href={`${API_URL}/v1/auth/google/start`} data-testid="google-login">
          Войти через Google
        </a>
        {DEV_LOGIN && (
          <form onSubmit={devLogin} className={styles.devLogin} aria-label="Вход для разработки">
            <label htmlFor="email">Тестовый вход (только dev)</label>
            <input id="email" type="email" required value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder="you@company.kz" />
            <button className="btn btn-quiet" type="submit" data-testid="dev-login" disabled={busy}>
              {busy ? "Входим…" : "Войти без Google"}
            </button>
            {err && <p className="error" role="alert">{err}</p>}
          </form>
        )}
      </main>
    </>
  );
}
