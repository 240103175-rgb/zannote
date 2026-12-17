"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { API_URL, api, errorText, safeNext, type Providers } from "@/lib/api/client";
import { hasSessionHint } from "@/lib/useMe";
import { safeCheckoutUrl } from "@/lib/checkout";
import { storedVisitor } from "@/lib/visit";
import { useT } from "@/lib/i18n/client";
import type { T } from "@/lib/i18n/core";
import styles from "./AuthForm.module.css";

type Mode = "login" | "register";

/** One form for both /login and /register: email + password, plus Google when it is configured. */
export function AuthForm({ mode }: { mode: Mode }) {
  const { t } = useT();
  const flow = useAuthFlow(mode, t);
  const isLogin = mode === "login";

  return (
    <>
      <SiteHeader />
      <main id="main" className={styles.page}>
        <div className={styles.card}>
          <div role="tablist" aria-label={t("au.tabs")} className={styles.tabs}>
            <Link role="tab" aria-selected={isLogin} href={`/login${flow.qs}`} data-testid="tab-login">{t("au.tabLogin")}</Link>
            <Link role="tab" aria-selected={!isLogin} href={`/register${flow.qs}`} data-testid="tab-register">{t("au.tabRegister")}</Link>
          </div>
          <h1 className={styles.title}>{isLogin ? t("au.welcome") : t("au.create")}</h1>
          <p className={styles.sub}>{isLogin ? t("au.subLogin") : t("au.subRegister")}</p>
          <ContextNotes query={flow.query} isLogin={isLogin} />
          <CredentialsForm mode={mode} flow={flow} />
          <AltProviders providers={flow.providers} busy={flow.busy} onDevLogin={flow.devLogin} />
          <p className={styles.switch}>
            {isLogin
              ? <>{t("au.noAccount")} <Link href={`/register${flow.qs}`}>{t("au.signUpLink")}</Link></>
              : <>{t("au.haveAccount")} <Link href={`/login${flow.qs}`}>{t("au.signInLink")}</Link></>}
          </p>
        </div>
      </main>
    </>
  );
}

/** Why the user is here: an invite to a shared notebook, or a paid plan waiting after sign-up. */
function ContextNotes({ query, isLogin }: { query: URLSearchParams | null; isLogin: boolean }) {
  const { t } = useT();
  const intent = query?.get("intent");
  const invited = query?.get("next")?.startsWith("/join/") ?? false;
  return (
    <>
      {invited && (
        <p className={styles.note} data-testid="invite-note">
          {t("au.invited", { action: isLogin ? t("au.invitedLogin") : t("au.invitedRegister") })}
        </p>
      )}
      {intent && <p className={styles.note}>{t("au.intent", { plan: intent === "team" ? t("tier.team") : "Pro" })}</p>}
    </>
  );
}

// no self-service reset yet: support verifies the address and resets the password by hand
const forgotMailto = (t: T) => "mailto:support@zannote.kz?subject=" + encodeURIComponent(t("au.forgotSubject"))
  + "&body=" + encodeURIComponent(t("au.forgotBody"));

type Flow = ReturnType<typeof useAuthFlow>;

function useAuthFlow(mode: Mode, t: T) {
  const [providers, setProviders] = useState<Providers | null>(null);
  const [fields, setFields] = useState({ email: "", name: "", password: "", password2: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState<URLSearchParams | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setQuery(q);
    const e = q.get("error");
    if (e) setErr(errorText({ detail: e }));
    api.GET("/v1/auth/providers").then(({ data }) => setProviders(data ?? null)).catch(() => setProviders(null));
    // already signed in? go straight on
    if (hasSessionHint()) api.GET("/v1/me").then(({ data }) => { if (data) void afterAuth(q); }).catch(() => undefined);
  }, []);

  const kept = new URLSearchParams(query ?? undefined);
  kept.delete("error");
  const qs = kept.size ? `?${kept.toString()}` : "";
  const set = (k: keyof typeof fields) => (v: string) => setFields((f) => ({ ...f, [k]: v }));

  async function finish(res: { error?: unknown; data?: unknown }) {
    if (res.error || !res.data) {
      setBusy(false);
      setErr(errorText(res.error));
      return;
    }
    await afterAuth(query ?? new URLSearchParams());
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const { email, name, password, password2 } = fields;
    if (mode === "register" && password !== password2) return setErr(t("au.mismatch"));
    setBusy(true);
    await finish(mode === "login"
      ? await api.POST("/v1/auth/login", { body: { email, password } })
      : await api.POST("/v1/auth/register", { body: { email, password, display_name: name, visitor_id: storedVisitor() } }));
  }

  async function devLogin() {
    if (!fields.email) return setErr(t("au.devNeedEmail"));
    setBusy(true);
    const display = fields.name || fields.email.split("@")[0] || fields.email;
    await finish(await api.POST("/v1/auth/dev-login", { body: { email: fields.email, display_name: display } }));
  }

  return { providers, fields, set, err, busy, query, qs, submit, devLogin };
}

async function afterAuth(q: URLSearchParams) {
  const intent = q.get("intent");
  if (intent === "pro" || intent === "team") {
    const { data } = await api.POST("/v1/billing/checkout", { body: { plan: intent, utm_source: q.get("utm_source") } });
    const target = data ? safeCheckoutUrl(data.checkout_url, window.location.origin) : null;
    if (target) return window.location.assign(target);
  }
  // full navigation so every header re-reads the new session cookie
  window.location.assign(safeNext(q.get("next")));
}

function CredentialsForm({ mode, flow }: { mode: Mode; flow: Flow }) {
  const { t } = useT();
  const [showPw, setShowPw] = useState(false);
  const isLogin = mode === "login";
  const { fields, set } = flow;
  return (
    <form onSubmit={flow.submit} className={styles.form}>
      {!isLogin && (
        <div>
          <label htmlFor="name">{t("au.name")}</label>
          <input id="name" required maxLength={200} autoComplete="name" value={fields.name}
            onChange={(e) => set("name")(e.target.value)} placeholder={t("au.namePh")} data-testid="auth-name" />
        </div>
      )}
      <div>
        <label htmlFor="email">{t("au.email")}</label>
        <input id="email" type="email" required autoComplete="email" value={fields.email}
          onChange={(e) => set("email")(e.target.value)} placeholder="you@company.kz" data-testid="auth-email" />
      </div>
      <PasswordField isLogin={isLogin} value={fields.password} onChange={set("password")} show={showPw} toggle={() => setShowPw((v) => !v)} />
      {isLogin && (
        <p className={styles.forgot}>
          <a href={forgotMailto(t)}>{t("au.forgot")}</a>
        </p>
      )}
      {!isLogin && (
        <div>
          <label htmlFor="password2">{t("au.password2")}</label>
          <input id="password2" type={showPw ? "text" : "password"} required minLength={8} maxLength={128}
            autoComplete="new-password" value={fields.password2} onChange={(e) => set("password2")(e.target.value)}
            data-testid="auth-password2" />
        </div>
      )}
      {flow.err && <p className="error" role="alert" data-testid="auth-error">{flow.err}</p>}
      <button className="btn" type="submit" disabled={flow.busy} aria-busy={flow.busy} data-testid="auth-submit">
        {submitLabel(t, isLogin, flow.busy)}
      </button>
      {!isLogin && (
        <p className={styles.fine}>
          {t("au.terms", { terms: "\u0000", privacy: "\u0001" }).split(/(\u0000|\u0001)/).map((part, i) =>
            part === "\u0000" ? <Link key={i} href="/terms">{t("au.termsLink")}</Link>
              : part === "\u0001" ? <Link key={i} href="/privacy">{t("au.privacyLink")}</Link> : part)}
        </p>
      )}
    </form>
  );
}

function submitLabel(t: T, isLogin: boolean, busy: boolean): string {
  if (busy) return isLogin ? t("au.busyLogin") : t("au.busyRegister");
  return isLogin ? t("au.submitLogin") : t("au.submitRegister");
}

function PasswordField({ isLogin, value, onChange, show, toggle }: {
  isLogin: boolean; value: string; onChange: (v: string) => void; show: boolean; toggle: () => void;
}) {
  const { t } = useT();
  const strength = passwordStrength(value, t);
  return (
    <div>
      <label htmlFor="password">{t("au.password")}</label>
      <div className={styles.pwRow}>
        <input id="password" type={show ? "text" : "password"} required minLength={isLogin ? 1 : 8} maxLength={128}
          autoComplete={isLogin ? "current-password" : "new-password"} value={value}
          onChange={(e) => onChange(e.target.value)} placeholder={isLogin ? t("au.pwLogin") : t("au.pwNew")}
          data-testid="auth-password" />
        <button type="button" className={styles.eye} onClick={toggle} aria-label={show ? t("au.pwHideLabel") : t("au.pwShowLabel")}>
          {show ? t("au.pwHide") : t("au.pwShow")}
        </button>
      </div>
      {!isLogin && value && (
        <div className={styles.strength} data-level={strength.level}>
          <i style={{ width: `${(strength.level / 4) * 100}%` }} />
          <span>{strength.label}</span>
        </div>
      )}
    </div>
  );
}

function AltProviders({ providers, busy, onDevLogin }: { providers: Providers | null; busy: boolean; onDevLogin: () => Promise<void> }) {
  const { t } = useT();
  if (!providers?.google && !providers?.dev_login) return null;
  return (
    <>
      <div className={styles.or}><span>{t("au.or")}</span></div>
      <div className={styles.alt}>
        {providers.google && (
          <a className="btn btn-quiet" href={`${API_URL}/v1/auth/google/start`} data-testid="google-login">
            <GoogleIcon /> {t("au.google")}
          </a>
        )}
        {providers.dev_login && (
          <button type="button" className="btn btn-quiet" onClick={() => void onDevLogin()} disabled={busy} data-testid="dev-login">
            {t("au.dev")}
          </button>
        )}
      </div>
    </>
  );
}

function passwordStrength(pw: string, t: T): { level: number; label: string } {
  let level = 0;
  if (pw.length >= 8) level++;
  if (pw.length >= 12) level++;
  if (/[A-ZА-ЯЁ]/.test(pw) && /[a-zа-яё]/.test(pw)) level++;
  if (/\d/.test(pw) && /[^\p{L}\d]/u.test(pw)) level++;
  if (pw.length < 8) return { level: 1, label: t("au.weak0") };
  return { level: Math.max(level, 1), label: [t("au.weak1"), t("au.weak1"), t("au.weak2"), t("au.weak3"), t("au.weak4")][level] ?? t("au.weak1") };
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
