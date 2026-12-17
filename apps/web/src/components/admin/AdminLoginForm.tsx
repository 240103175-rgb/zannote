"use client";

import Link from "next/link";
import { useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { api, errorText } from "@/lib/api/client";
import styles from "@/components/AuthForm.module.css";
import { useT } from "@/lib/i18n/client";

/**
 * Separate admin sign-in (#319): the password is asked again on its own page, every time,
 * and opens a short (2 h) admin session that is not part of the ordinary account session.
 */
export function AdminLoginForm() {
  const { t } = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    const { data, error } = await api.POST("/v1/admin/login", { body: { email, password } });
    if (!data) {
      setBusy(false);
      setPassword("");
      return setErr(errorText(error));
    }
    window.location.assign("/admin");
  }

  return (
    <>
      <SiteHeader />
      <main id="main" className={styles.page}>
        <div className={styles.card}>
          <h1 className={styles.title}>{t("adm.title")}</h1>
          <p className={styles.sub}>
            {t("adm.sub")}
          </p>
          <form onSubmit={submit} className={styles.form}>
            <div>
              <label htmlFor="admin-email">{t("adm.email")}</label>
              <input id="admin-email" type="email" required autoComplete="username" value={email}
                onChange={(e) => setEmail(e.target.value)} data-testid="admin-login-email" />
            </div>
            <div>
              <label htmlFor="admin-password">{t("au.password")}</label>
              <input id="admin-password" type="password" required maxLength={128} autoComplete="current-password"
                value={password} onChange={(e) => setPassword(e.target.value)} data-testid="admin-login-password" />
            </div>
            {err && <p className="error" role="alert" data-testid="admin-login-error">{err}</p>}
            <button className="btn" type="submit" disabled={busy} aria-busy={busy} data-testid="admin-login-submit">
              {busy ? t("adm.busy") : t("adm.submit")}
            </button>
          </form>
          <p className={styles.switch}><Link href="/">{t("adm.back")}</Link></p>
        </div>
      </main>
    </>
  );
}
