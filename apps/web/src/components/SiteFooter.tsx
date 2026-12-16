"use client";

import Link from "next/link";
import { useT } from "@/lib/i18n/client";
import styles from "@/app/landing.module.css";

export function SiteFooter() {
  const { t } = useT();
  return (
    <footer className={`wrap ${styles.footer}`}>
      <div>
        <nav className={styles.footerNav} aria-label={t("footer.nav")}>
          <Link href="/#how">{t("nav.how")}</Link>
          <Link href="/library">{t("menu.library")}</Link>
          <Link href="/pricing">{t("nav.pricing")}</Link>
          <Link href="/terms">{t("footer.terms")}</Link>
          <Link href="/privacy">{t("footer.privacy")}</Link>
          <a href="mailto:support@zannote.kz">support@zannote.kz</a>
        </nav>
        <p className="disclaimer">
          {t("footer.disclaimer")}
        </p>
      </div>
      <p className={styles.signoff}>{t("footer.signoff")}</p>
    </footer>
  );
}
