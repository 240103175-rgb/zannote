"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { type User } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import { logout, useSession } from "@/lib/useMe";
import { Skeleton } from "./Skeleton";
import styles from "./ui.module.css";

/** Header right side: "Войти / Регистрация" for guests, an account menu for signed-in users. */
export function UserMenu({ me: given, extra }: { me?: User | null; extra?: React.ReactNode }) {
  const { t } = useT();
  const session = useSession();
  const me = given !== undefined ? given : session.me;
  const loading = given === undefined && session.loading;

  if (loading) return <>{extra}</>;
  // signed-in pages pass `me` from useMe: null there means "still loading" (guests are sent to
  // /login), so hold the avatar's place instead of flashing «Войти» at a signed-in user
  if (given === null) {
    return (
      <>
        {extra}
        <span className={styles.menuBtn} aria-hidden="true" style={{ cursor: "default" }}>
          <Skeleton w={28} h={28} r="50%" />
          <span className={styles.menuName}><Skeleton w={72} h={12} /></span>
        </span>
      </>
    );
  }
  if (!me) {
    return (
      <>
        {extra}
        <Link href="/login" data-testid="nav-login">{t("nav.login")}</Link>
        {/* on a phone the hero CTA already leads to sign-up; the header keeps «Войти» and the gear */}
        <Link href="/register" className="btn btn-quiet hide-xs" data-testid="nav-register">{t("nav.register")}</Link>
      </>
    );
  }
  return (
    <>
      {extra}
      <AccountDropdown me={me} />
    </>
  );
}

function AccountDropdown({ me }: { me: User }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div className={styles.menu} ref={ref}>
      <button type="button" className={styles.menuBtn} aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen((o) => !o)} data-testid="user-menu">
        <span className={styles.avatar} aria-hidden="true">{(me.display_name || me.email).slice(0, 1)}</span>
        <span className={styles.menuName}>{me.display_name}</span>
      </button>
      {open && (
        <div className={styles.menuList} role="menu">
          <div className={styles.menuWho}>
            <strong>{me.display_name}</strong>
            <span>{me.email}</span>
            <span>{t("menu.plan", { plan: t(`plan.${me.plan}`) })}</span>
          </div>
          <Link href="/app" role="menuitem" onClick={() => setOpen(false)}>{t("nav.myNotebooks")}</Link>
          <Link href="/app/account" role="menuitem" onClick={() => setOpen(false)}>{t("menu.profile")}</Link>
          <Link href="/app/account#billing" role="menuitem" onClick={() => setOpen(false)}>{t("menu.billing")}</Link>
          <Link href="/library" role="menuitem" onClick={() => setOpen(false)}>{t("menu.library")}</Link>
          <Link href="/library/saved" role="menuitem" onClick={() => setOpen(false)}>{t("menu.saved")}</Link>
          <Link href="/pricing" role="menuitem" onClick={() => setOpen(false)}>{t("nav.pricing")}</Link>
          <button type="button" role="menuitem" onClick={() => void logout()} data-testid="logout">{t("menu.logout")}</button>
        </div>
      )}
    </div>
  );
}
