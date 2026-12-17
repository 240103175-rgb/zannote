import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import styles from "../library.module.css";
import { SavedList } from "./SavedList";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("saved.metaTitle"), robots: { index: false } };
}

/** The reader's own shelf of law articles, with notes (#294). */
export default async function SavedPage() {
  const { t } = await getT();
  return (
    <>
      <SiteHeader right={<UserMenu />} />
      <main id="main" className={`wrap ${styles.page}`}>
        <nav className={styles.crumbs} aria-label={t("lib.crumbs")}>
          <Link href="/library">{t("lib.library")}</Link><span>›</span><span>{t("saved.title")}</span>
        </nav>
        <Link href="/library" className={styles.back} data-testid="saved-back">{t("saved.back")}</Link>
        <header className={styles.lawHead}>
          <h1>{t("saved.title")}</h1>
          <p className={styles.lede}>{t("saved.lede")}</p>
        </header>
        <SavedList />
      </main>
      <SiteFooter />
    </>
  );
}
