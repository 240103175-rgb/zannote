import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import styles from "../library.module.css";
import { SavedList } from "./SavedList";

export const metadata: Metadata = { title: "Сохранённые статьи — ZanNote", robots: { index: false } };

/** The reader's own shelf of law articles, with notes (#294). */
export default function SavedPage() {
  return (
    <>
      <SiteHeader right={<UserMenu />} />
      <main id="main" className={`wrap ${styles.page}`}>
        <nav className={styles.crumbs} aria-label="Навигация">
          <Link href="/library">Библиотека</Link><span>›</span><span>Сохранённые статьи</span>
        </nav>
        <Link href="/library" className={styles.back} data-testid="saved-back">← Все законы</Link>
        <header className={styles.lawHead}>
          <h1>Сохранённые статьи</h1>
          <p className={styles.lede}>Статьи, к которым вы возвращаетесь, — с вашими заметками. Видны только вам.</p>
        </header>
        <SavedList />
      </main>
      <SiteFooter />
    </>
  );
}
