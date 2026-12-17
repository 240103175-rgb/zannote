"use client";

import { Crumbs } from "@/components/Crumbs";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { PricingButton } from "@/components/PricingButton";
import { PrefsPanel } from "@/components/PrefsPanel";
import { SiteHeader } from "@/components/SiteHeader";
import { MetersSkeleton, UsageMeters } from "@/components/UsageMeters";
import { Loading, Skeleton, SkeletonText } from "@/components/Skeleton";
import { UserMenu } from "@/components/UserMenu";
import { LangSwitch } from "@/components/LangSwitch";
import { useT } from "@/lib/i18n/client";
import ui from "@/components/ui.module.css";
import {
  api, errorText, formatDate, formatKzt,
  type Payment, type Subscription, type Usage, type User,
} from "@/lib/api/client";
import { useMe } from "@/lib/useMe";
import styles from "./account.module.css";
import type { T } from "@/lib/i18n/core";

export default function Account() {
  const { me, reload } = useMe();
  const { t } = useT();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [sub, setSub] = useState<Subscription | null>(null);

  const loadBilling = useCallback(async () => {
    const [u, s] = await Promise.all([api.GET("/v1/billing/usage"), api.GET("/v1/billing/subscription")]);
    setUsage(u.data ?? null);
    setSub(s.data ?? null);
  }, []);
  useEffect(() => { void loadBilling(); }, [loadBilling]);

  // scroll to #billing etc. once, when the content first appears (not on every reload)
  const scrolled = useRef(false);
  useEffect(() => {
    if (scrolled.current || !me || !sub) return;
    scrolled.current = true;
    if (window.location.hash) document.querySelector(window.location.hash)?.scrollIntoView();
  }, [me, sub]);

  return (
    <>
      <SiteHeader right={<UserMenu me={me} extra={<Link href="/app" className="hide-sm">{t("acc.myNotebooks")}</Link>} />} />
      <main id="main" className={`wrap ${styles.page}`}>
        <Crumbs testId="account-crumbs" fallback="/app" trail={[{ href: "/app", label: t("crumb.home") }, { label: t("acc.title") }]} />
        <h1>{t("acc.title")}</h1>
        {!me ? (
          <AccountSkeleton />
        ) : (
          <div className={styles.grid}>
            <nav className={styles.side} aria-label={t("acc.sections")}>
              <a href="#profile">{t("acc.profile")}</a>
              <a href="#security">{t("acc.security")}</a>
              <a href="#billing">{t("acc.billing")}</a>
              <a href="#telegram">Telegram</a>
              <a href="#appearance">{t("acc.appearance")}</a>
              <a href="#danger">{t("acc.danger")}</a>
            </nav>
            <div className={styles.sections}>
              <Profile me={me} onSaved={reload} />
              <Security me={me} onSaved={reload} />
              <Billing sub={sub} usage={usage} onChange={async () => { await loadBilling(); await reload(); }} />
              <Telegram me={me} onChange={reload} />
              <section id="appearance" className={ui.card}>
                <h2>{t("acc.appearance")}</h2>
                <div style={{ maxWidth: 360 }}><PrefsPanel /></div>
              </section>
              <Danger me={me} />
            </div>
          </div>
        )}
      </main>
    </>
  );
}

/** The page's shape — side menu and the first two cards — while the account loads. */
function AccountSkeleton() {
  const { t } = useT();
  return (
    <Loading label={t("acc.loading")} className={styles.grid}>
      <div className={styles.side} aria-hidden="true">
        {[60, 85, 70, 50, 65, 80].map((w) => <Skeleton key={w} w={`${w}%`} h={14} style={{ margin: "10px 0" }} />)}
      </div>
      <div className={styles.sections}>
        {[0, 1].map((i) => (
          <div key={i} className={ui.card}>
            <Skeleton w="35%" h={22} />
            <SkeletonText lines={2} />
            <Skeleton h={44} r={10} />
            <Skeleton h={44} r={10} />
          </div>
        ))}
      </div>
    </Loading>
  );
}

function useFlash(): [string | null, (m: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  const flash = useCallback((m: string) => {
    setMsg(m);
    setTimeout(() => setMsg(null), 3500);
  }, []);
  return [msg, flash];
}

function Profile({ me, onSaved }: { me: User; onSaved: () => Promise<void> }) {
  const { t, tag } = useT();
  const [name, setName] = useState(me.display_name);
  const [locale, setLocale] = useState<"ru" | "kk">(me.locale === "kk" ? "kk" : "ru");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, flash] = useFlash();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const { error } = await api.PATCH("/v1/me", { body: { display_name: name, locale } });
    setBusy(false);
    if (error) return setErr(errorText(error));
    flash(t("acc.saved"));
    await onSaved();
  }

  const dirty = name.trim() !== me.display_name || locale !== me.locale;
  return (
    <section id="profile" className={ui.card}>
      <h2>{t("acc.profile")}</h2>
      <form onSubmit={save} className={styles.form}>
        <div className={ui.field}>
          <label htmlFor="p-name">{t("acc.name")}</label>
          <input id="p-name" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} data-testid="profile-name" />
          <p className={ui.hint}>{t("acc.nameHint")}</p>
        </div>
        <div className={ui.field}>
          <label htmlFor="p-email">{t("acc.email")}</label>
          <input id="p-email" value={me.email} disabled />
        </div>
        <div className={ui.field}>
          <label htmlFor="p-locale">{t("acc.answerLang")}</label>
          <select id="p-locale" value={locale} onChange={(e) => setLocale(e.target.value as "ru" | "kk")} aria-describedby="p-locale-hint">
            <option value="ru" lang="ru">Русский</option>
            <option value="kk" lang="kk">Қазақша</option>
          </select>
          <p className={ui.hint} id="p-locale-hint">{t("acc.answerLangHint")}</p>
        </div>
        <div className={ui.field}>
          <label id="p-ui-lang">{t("lang.label")}</label>
          <LangSwitch variant="full" />
          <p className={ui.hint}>{t("lang.note")}</p>
        </div>
        <div className={ui.row}>
          <button className={`btn ${ui.btnSmall}`} type="submit" disabled={busy || !dirty} aria-busy={busy} data-testid="profile-save">
            {busy ? t("common.saving") : t("common.save")}
          </button>
          {ok && <p className={ui.ok} role="status">{ok}</p>}
          {err && <p className="error" role="alert">{err}</p>}
        </div>
        <p className={ui.hint}>{t("acc.created", { date: formatDate(me.created_at, tag) })}</p>
      </form>
    </section>
  );
}

function Security({ me, onSaved }: { me: User; onSaved: () => Promise<void> }) {
  const { t } = useT();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [next2, setNext2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, flash] = useFlash();

  async function change(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (next !== next2) return setErr(t("acc.pwMismatch"));
    setBusy(true);
    const { error } = await api.POST("/v1/me/password", {
      body: { current_password: me.has_password ? current : null, new_password: next },
    });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setCurrent(""); setNext(""); setNext2("");
    flash(me.has_password ? t("acc.pwChanged") : t("acc.pwSet"));

    await onSaved();
  }

  const [ending, setEnding] = useState(false);
  async function everywhere() {
    setEnding(true);
    const { error } = await api.POST("/v1/auth/logout-all");
    setEnding(false);
    if (error) return setErr(errorText(error));
    flash(t("acc.sessionsEnded"));
  }

  return (
    <section id="security" className={ui.card}>
      <h2>{t("acc.security")}</h2>
      <LoginMethods me={me} />
      <form onSubmit={change} className={styles.form}>
        <h3 className={styles.h3}>{pwTitle(me, t)}</h3>
        {me.has_password && (
          <div className={ui.field}>
            <label htmlFor="pw-cur">{t("acc.pwCurrent")}</label>
            <input id="pw-cur" type="password" autoComplete="current-password" required value={current}
              onChange={(e) => setCurrent(e.target.value)} data-testid="pw-current" />
          </div>
        )}
        <div className={styles.two}>
          <div className={ui.field}>
            <label htmlFor="pw-new">{t("acc.pwNew")}</label>
            <input id="pw-new" type="password" autoComplete="new-password" required minLength={8} value={next}
              onChange={(e) => setNext(e.target.value)} data-testid="pw-new" />
          </div>
          <div className={ui.field}>
            <label htmlFor="pw-new2">{t("acc.pwRepeat")}</label>
            <input id="pw-new2" type="password" autoComplete="new-password" required minLength={8} value={next2}
              onChange={(e) => setNext2(e.target.value)} data-testid="pw-new2" />
          </div>
        </div>
        <div className={ui.row}>
          <button className={`btn ${ui.btnSmall}`} type="submit" disabled={busy} aria-busy={busy} data-testid="pw-save">
            {busy ? t("common.saving") : pwTitle(me, t)}
          </button>
          {ok && <p className={ui.ok} role="status">{ok}</p>}
          {err && <p className="error" role="alert">{err}</p>}
        </div>
      </form>
      <div className={styles.divider} />
      <div className={ui.cardHead}>
        <div>
          <h3 className={styles.h3}>{t("acc.sessions")}</h3>
          <p className={ui.hint}>{t("acc.sessionsHint")}</p>
        </div>
        <button type="button" className={`btn btn-quiet ${ui.btnSmall}`} onClick={() => void everywhere()}
          disabled={ending} aria-busy={ending} data-testid="logout-all">
          {ending ? t("acc.ending") : t("acc.logoutAll")}
        </button>
      </div>
    </section>
  );
}

function Billing({ sub, usage, onChange }: { sub: Subscription | null; usage: Usage | null; onChange: () => Promise<void> }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  async function act(path: "/v1/billing/cancel" | "/v1/billing/resume") {
    setBusy(true);
    setErr(null);
    const { error } = await api.POST(path);
    setBusy(false);
    setConfirmCancel(false);
    if (error) return setErr(errorText(error));
    await onChange();
  }

  if (!sub || !usage) {
    return (
      <section id="billing" className={ui.card}>
        <div className={ui.cardHead}><h2>{t("acc.billing")}</h2><Skeleton w={64} h={22} r={999} /></div>
        <Skeleton w="70%" h={14} />
        <MetersSkeleton />
        <div className={ui.row}><Skeleton w={220} h={46} r={12} /><Skeleton w={200} h={46} r={12} /></div>
      </section>
    );
  }

  return (
    <section id="billing" className={ui.card} data-testid="billing">
      <div className={ui.cardHead}>
        <h2>{t("acc.billing")}</h2>
        <span className={ui.badge} data-plan={sub.plan} data-testid="plan-badge">{t(`plan.${sub.plan}`)}</span>
      </div>
      <SubStatus sub={sub} />

      <UsageMeters usage={usage} />

      <PlanActions sub={sub} busy={busy} onCancel={() => setConfirmCancel(true)} onResume={() => void act("/v1/billing/resume")} />
      {err && <p className="error" role="alert">{err}</p>}
      {sub.payment_mode === "fake" && <p className={ui.hint}>{t("acc.fakePay")}</p>}

      <h3 className={styles.h3}>{t("acc.payHistory")}</h3>
      <PaymentsTable payments={sub.payments} />

      {confirmCancel && (
        <CancelDialog sub={sub} busy={busy} onConfirm={() => void act("/v1/billing/cancel")} onClose={() => setConfirmCancel(false)} />
      )}
    </section>
  );
}

function Telegram({ me, onChange }: { me: User; onChange: () => Promise<void> }) {
  const { t } = useT();
  const [link, setLink] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function connect() {
    setBusy(true);
    setErr(null);
    const { data, error } = await api.POST("/v1/telegram/link");
    setBusy(false);
    if (error || !data) return setErr(errorText(error));
    setLink(data.deep_link);
    window.open(data.deep_link, "_blank", "noopener");
  }

  async function disconnect() {
    setBusy(true);
    const { error } = await api.DELETE("/v1/telegram/link");
    setBusy(false);
    if (error) return setErr(errorText(error));
    await onChange();
  }

  return (
    <section id="telegram" className={ui.card}>
      <div className={ui.cardHead}>
        <h2>Telegram</h2>
        <span className={ui.badge} data-plan={me.telegram_linked ? "pro" : "free"}>{me.telegram_linked ? t("acc.tgOn") : t("acc.tgOff")}</span>
      </div>
      <p className={ui.hint}>{t("acc.tgHint")}</p>
      <div className={ui.row}>
        {me.telegram_linked ? (
          <button type="button" className={`btn btn-quiet ${ui.btnSmall}`} onClick={() => void disconnect()} disabled={busy} aria-busy={busy}>
            {busy ? t("acc.tgDisconnecting") : t("acc.tgDisconnect")}
          </button>
        ) : (
          <button type="button" className={`btn ${ui.btnSmall}`} onClick={() => void connect()} disabled={busy} aria-busy={busy} data-testid="tg-connect">
            {busy ? t("acc.tgCreating") : t("acc.tgConnect")}
          </button>
        )}
        {link && !me.telegram_linked && (
          <span className={ui.hint}>{t("acc.tgLink1")} <a href={link} target="_blank" rel="noopener noreferrer">{t("acc.tgOpen")}</a>. {t("acc.tgLink2")}</span>
        )}
      </div>
      {err && <p className="error" role="alert">{err}</p>}
    </section>
  );
}

function Danger({ me }: { me: User }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const { error } = await api.POST("/v1/me/delete", { body: { confirm_email: email } });
    if (error) {
      setBusy(false);
      return setErr(errorText(error));
    }
    window.location.assign("/?deleted=1");
  }

  return (
    <section id="danger" className={`${ui.card} ${ui.danger}`}>
      <h2>{t("acc.danger")}</h2>
      <p className={ui.hint}>{t("acc.dangerText")}</p>
      <div><button type="button" className={`btn ${ui.btnDanger} ${ui.btnSmall}`} onClick={() => setOpen(true)} data-testid="delete-account">{t("acc.delete")}</button></div>
      {open && (
        <Dialog title={t("acc.deleteTitle")} onClose={() => setOpen(false)}>
          <form onSubmit={remove} className={styles.form}>
            <p>{t("acc.deleteConfirm")} <strong>{me.email}</strong></p>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={me.email}
              aria-label={t("acc.deleteEmail")} data-testid="delete-confirm-email" />
            {err && <p className="error" role="alert">{err}</p>}
            <div className={ui.row}>
              <button type="submit" className={`btn ${ui.btnDanger}`} disabled={busy || email.trim().toLowerCase() !== me.email.toLowerCase()}
                aria-busy={busy} data-testid="delete-confirm">
                {busy ? t("acc.deleting") : t("acc.deleteForever")}
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>{t("common.cancel")}</button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}

function pwTitle(me: User, t: T): string {
  return me.has_password ? t("acc.pwChange") : t("acc.pwCreate");
}

function LoginMethods({ me }: { me: User }) {
  const { t } = useT();
  const rows: [string, boolean, string, string][] = [
    [t("acc.mEmail"), me.has_password, t("acc.mOn"), t("acc.mPwOff")],
    ["Google", me.has_google, t("acc.mLinked"), t("acc.mNotLinked")],
  ];
  return (
    <ul className={styles.methods}>
      {rows.map(([label, on, yes, no]) => (
        <li key={label}><span>{label}</span><span className={ui.badge} data-plan={on ? "pro" : "free"}>{on ? yes : no}</span></li>
      ))}
    </ul>
  );
}

function SubStatus({ sub }: { sub: Subscription }) {
  const { t, tag } = useT();
  if (sub.plan === "free") {
    return <p className={styles.status}>{t("acc.subFree")}</p>;
  }
  const date = formatDate(sub.current_period_end, tag);
  if (sub.cancel_at_period_end) {
    return (
      <p className={styles.status} data-testid="sub-status">
        {t("acc.subCancelled", { plan: t(`plan.${sub.plan}`), date })}
      </p>
    );
  }
  return <p className={styles.status} data-testid="sub-status">{t("acc.subActive", { date })}</p>;
}

function PlanActions({ sub, busy, onCancel, onResume }: { sub: Subscription; busy: boolean; onCancel: () => void; onResume: () => void }) {
  const { t } = useT();
  const paid = sub.plan !== "free";
  return (
    <div className={ui.row}>
      {sub.plan !== "pro" && <PricingButton plan="pro" label={sub.plan === "team" ? t("acc.toPro") : t("acc.getPro")} quiet={sub.plan === "team"} />}
      {sub.plan !== "team" && <PricingButton plan="team" label={t("acc.getTeam")} quiet />}
      {paid && !sub.cancel_at_period_end && (
        <button type="button" className="btn btn-quiet" onClick={onCancel} disabled={busy} data-testid="cancel-sub">{t("acc.cancelSub")}</button>
      )}
      {paid && sub.cancel_at_period_end && (
        <button type="button" className="btn" onClick={onResume} disabled={busy} aria-busy={busy} data-testid="resume-sub">
          {busy ? t("acc.resuming") : t("acc.resume")}
        </button>
      )}
      <Link href="/pricing" className={ui.linkBtn}>{t("acc.compare")}</Link>
    </div>
  );
}

function PaymentsTable({ payments }: { payments: Payment[] }) {
  const { t, tag } = useT();
  if (payments.length === 0) return <p className={ui.hint}>{t("acc.noPayments")}</p>;
  return (
    <div className={styles.tableWrap}>
      <table className={ui.table} data-testid="payments">
        <thead><tr><th>{t("acc.pDate")}</th><th>{t("acc.pPlan")}</th><th>{t("acc.pCard")}</th><th>{t("acc.pStatus")}</th><th className={ui.num}>{t("acc.pAmount")}</th></tr></thead>
        <tbody>
          {payments.map((p) => (
            <tr key={p.id}>
              <td>{formatDate(p.created_at, tag)}</td>
              <td>{t(`plan.${p.plan}`)}</td>
              <td>{p.card_last4 ? `•••• ${p.card_last4}` : "—"}</td>
              <td>{p.status === "paid" ? t("acc.pPaid") : p.status}{p.provider === "fake" ? t("acc.pTest") : ""}</td>
              <td className={ui.num}>{formatKzt(p.amount_kzt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CancelDialog({ sub, busy, onConfirm, onClose }: { sub: Subscription; busy: boolean; onConfirm: () => void; onClose: () => void }) {
  const { t, tag } = useT();
  return (
    <Dialog title={t("acc.cancelTitle")} onClose={onClose}>
      <p>{t("acc.cancelText", { plan: t(`plan.${sub.plan}`), date: formatDate(sub.current_period_end, tag) })}</p>
      <div className={ui.row}>
        <button type="button" className={`btn ${ui.btnDanger}`} onClick={onConfirm} disabled={busy} aria-busy={busy} data-testid="confirm-cancel">
          {busy ? t("acc.cancelling") : t("acc.cancelYes")}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onClose}>{t("acc.keep")}</button>
      </div>
    </Dialog>
  );
}
