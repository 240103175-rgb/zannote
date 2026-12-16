"use client";

import Link from "next/link";
import { useT } from "@/lib/i18n/client";
import { LangSwitch } from "./LangSwitch";
import { Garland } from "./Garland";
import { PrefsMenu } from "./PrefsMenu";
import { SearchButton } from "./CommandPalette";
import styles from "./SiteHeader.module.css";

export function SiteHeader({ right, tone = "light" }: { right?: React.ReactNode; tone?: "light" | "dark" }) {
  const { t } = useT();
  return (
    <header className={styles.header} data-tone={tone}>
      {/* WCAG 2.4.1: the first Tab lands here; every page's <main> has id="main" */}
      <a href="#main" className="skip-link">{t("nav.skip")}</a>
      <div className={`wrap ${styles.row}`}>
        <Link href="/" className={styles.mark} aria-label={t("nav.home")}>
          <svg viewBox="0 0 28 22" width="28" height="22" aria-hidden="true" className={styles.logo}>
            {/* two sheets — the contract and the law — and the wire between them */}
            <rect x="1" y="1" width="11" height="20" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <rect x="16" y="1" width="11" height="20" rx="2.5" fill="#2F8F74" />
            <path d="M8 11h11" stroke="#C81E2C" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          <span>Zan<em>Note</em></span>
        </Link>
        <nav className={styles.nav}><SearchButton /><Link href="/library" className="hide-xs" data-testid="nav-library">{t("nav.library")}</Link>{right}<LangSwitch /><PrefsMenu /></nav>
      </div>
      <Garland />
    </header>
  );
}
