import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import { LibrarySearch } from "./LibrarySearch";
import styles from "./library.module.css";

const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

type Law = { slug: string; title: string; summary: string; ready: boolean; chunk_count: number };

export const metadata: Metadata = {
  title: "Библиотека законов РК — ZanNote",
  description: "Кодексы и законы Казахстана по статьям: поиск по номеру статьи и по словам, ссылки на статьи, цитаты.",
};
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
  const ready = items.filter((l) => l.ready);
  return (
    <>
      <SiteHeader right={<UserMenu />} />
      <main id="main" className={`wrap ${styles.page}`}>
        <nav className={styles.crumbs} aria-label="Навигация"><Link href="/">Главная</Link><span>›</span><span>Библиотека</span></nav>
        <header className={styles.lawHead}>
          <h1>Библиотека законов</h1>
          <p className={styles.lede}>
            Законы Казахстана, разбитые на статьи и хранящиеся в ZanNote: читаются и ищутся, даже когда
            adilet.zan.kz недоступен. Ищите по номеру статьи («ст. 68») или по словам.
          </p>
        </header>
        <LibrarySearch />
        {ready.length === 0 ? (
          <p className={styles.empty} data-testid="library-empty">
            Законы ещё загружаются в библиотеку. Обновите страницу через несколько минут.
          </p>
        ) : (
          <section aria-labelledby="laws-h">
            <h2 id="laws-h" className="sr-only">Законы</h2>
            <div className={styles.cards}>
              {ready.map((l) => (
                <Link key={l.slug} href={`/library/${l.slug}`} className={styles.card} data-testid="library-law">
                  <h2>{l.title}</h2>
                  <p>{l.summary}</p>
                  <span className={styles.meta}>{l.chunk_count.toLocaleString("ru-RU")} фрагментов текста</span>
                </Link>
              ))}
            </div>
          </section>
        )}
        {items.some((l) => !l.ready) && (
          <p className={styles.meta}>Ещё готовятся: {items.filter((l) => !l.ready).map((l) => l.title).join(", ")}.</p>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
