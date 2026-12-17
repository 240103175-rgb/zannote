import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import { LibrarySearch } from "./LibrarySearch";
import styles from "./library.module.css";
import { getT } from "@/lib/i18n/server";
import { formatNumber } from "@/lib/i18n/core";
import { canonical } from "@/lib/seo";

const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

type Law = { slug: string; title: string; summary: string; ready: boolean; chunk_count: number };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("lib.metaTitle"), description: t("lib.metaDesc"), alternates: canonical("/library") };
}
export const revalidate = 300;

async function laws(): Promise<Law[]> {
  try {
    const r = await fetch(`${API}/v1/library`, { next: { revalidate: 300 } });
    return r.ok ? ((await r.json()) as { items: Law[] }).items : [];
  } catch {
    return [];
  }
}

/** Public law library (#270): read and search laws from ZanNote's own database. */
export default async function Library() {
  const items = await laws();
  const { t, lang } = await getT();
  const ready = items.filter((l) => l.ready);
  return (
    <>
      <SiteHeader right={<UserMenu />} />
      <main id="main" className={`wrap ${styles.page}`}>
        <nav className={styles.crumbs} aria-label={t("lib.crumbs")}><Link href="/">{t("lib.home")}</Link><span>›</span><span>{t("lib.library")}</span></nav>
        <header className={styles.lawHead}>
          <h1>{t("lib.title")}</h1>
          <p className={styles.lede}>
            {t("lib.lede")}{lang !== "ru" && <> {t("lib.textLang")}</>}
          </p>
        </header>
        <LibrarySearch />
        {ready.length === 0 ? (
          <p className={styles.empty} data-testid="library-empty">
            {t("lib.empty")}
          </p>
        ) : (
          <section aria-labelledby="laws-h">
            <h2 id="laws-h" className="sr-only">{t("lib.laws")}</h2>
            <div className={styles.cards}>
              {ready.map((l) => (
                <Link key={l.slug} href={`/library/${l.slug}`} className={styles.card} data-testid="library-law">
                  <h2 data-content>{l.title}</h2>
                  <p data-content>{l.summary}</p>
                  <span className={styles.meta}>{t("lib.fragments", { n: formatNumber(lang, l.chunk_count) })}</span>
                </Link>
              ))}
            </div>
          </section>
        )}
        {items.some((l) => !l.ready) && (
          <p className={styles.meta} data-content>{t("lib.preparing", { list: items.filter((l) => !l.ready).map((l) => l.title).join(", ") })}</p>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
