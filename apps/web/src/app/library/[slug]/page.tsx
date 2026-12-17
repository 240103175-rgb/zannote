import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import { buildToc, type LawArticle } from "@/lib/law";
import { formatDate } from "@/lib/api/client";
import { AddLawToNotebook, ArticleTools, FindInLaw, SavedLink, SavedProvider, ScrollToArticle } from "../LawTools";
import styles from "../library.module.css";
import { getT } from "@/lib/i18n/server";
import { LANG_TAG, formatNumber, type T } from "@/lib/i18n/core";
import { canonical, jsonLd, lawJsonLd } from "@/lib/seo";

const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

type LawMeta = {
  official_ref?: string | null; adopted_on?: string | null; effective_on?: string | null; last_amended_on?: string | null;
  legal_status?: "in_force" | "repealed" | "unknown"; meta_source_url?: string | null; meta_checked_at?: string | null;
  amended_in_text_on?: string | null; repealed_articles?: number; synced_at?: string | null;
};
type LawText = { slug: string; title: string; summary: string; url: string; loaded_at: string | null; meta?: LawMeta; articles: LawArticle[] };
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ article?: string; from?: string }> };

async function load(slug: string): Promise<LawText | null> {
  const r = await fetch(`${API}/v1/library/${encodeURIComponent(slug)}/text`, { next: { revalidate: 3600 } });
  return r.ok ? ((await r.json()) as LawText) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const law = await load((await params).slug);
  const { t } = await getT();
  // one canonical URL per law: ?article=…&from=… views are the same page (#369)
  return law
    ? { title: t("law.metaTitle", { title: law.title }), description: law.summary, alternates: canonical(`/library/${encodeURIComponent(law.slug)}`) }
    : {};
}

/** Back to where the reader came from (search results), or to the library. Same-site only. */
function backHref(from: string | undefined): string {
  return from && from.startsWith("/library") && !from.startsWith("//") ? from : "/library";
}

function backLabel(back: string, t: T): string {
  if (back === "/library") return t("law.allLaws");
  return back.startsWith("/library/saved") ? t("law.toSaved") : t("law.toResults");
}

/** A law read article by article from ZanNote's own database (#270). */
export default async function LawPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { article, from } = await searchParams;
  const law = await load(slug);
  if (!law) notFound();
  const { t, lang } = await getT();
  const toc = buildToc(law.articles);
  const back = backHref(from);
  return (
    <>
      <SiteHeader right={<UserMenu />} />
      <main id="main" className={`wrap ${styles.page}`}>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(lawJsonLd(SITE, law)) }} />
        <nav className={styles.crumbs} aria-label={t("lib.crumbs")}>
          <Link href="/library">{t("lib.library")}</Link><span>›</span><span data-content>{law.title}</span>
        </nav>
        <Link href={back} className={styles.back} data-testid="law-back">← {backLabel(back, t)}</Link>
        <header className={styles.lawHead}>
          <h1 data-testid="law-title" className="selectable" data-content>{law.title}</h1>
          {law.summary && <p className={styles.lede} data-content>{law.summary}</p>}
          <p className={styles.meta}>
            {t("law.meta", { n: formatNumber(lang, law.articles.length), date: formatDate(law.loaded_at, LANG_TAG[lang]) })}
            {law.url && <> · <a href={law.url} target="_blank" rel="noreferrer">{t("law.original")}</a></>}
          </p>
          <p className={styles.meta}>
            {t("law.stale")}{lang !== "ru" && <> {t("lib.textLang")}</>}
          </p>
          <LegalStatus meta={law.meta ?? {}} t={t} tag={LANG_TAG[lang]} />
          <div className={styles.actions}><AddLawToNotebook slug={law.slug} title={law.title} /><SavedLink /></div>
        </header>
        <div className={styles.reader}>
          <nav className={styles.toc} aria-label={t("law.toc")} data-content>
            {toc.map((ch, i) => (
              <details key={`${ch.label}-${i}`} open={toc.length <= 12}>
                <summary>{ch.label || t("law.articles")}</summary>
                <ol>{ch.articles.map((a) => <li key={a.ord}><a href={`#c-${a.ord}`}>{a.label}</a></li>)}</ol>
              </details>
            ))}
          </nav>
          <SavedProvider slug={law.slug}>
          <div className={styles.text}>
            <FindInLaw />
            {law.articles.map((a) => (
              <article key={a.ord} id={`c-${a.ord}`} className={styles.article} data-article data-testid="law-article">
                <div className={styles.articlePath}>
                  <span data-content>{a.path}</span>
                  {a.repealed && <span className={styles.repealed} data-testid="article-repealed">{t("law.repealed")}</span>}
                  {a.amended_on && <span className={styles.amended}>{t("law.amendedOn", { date: formatDate(a.amended_on, LANG_TAG[lang]) })}</span>}
                  <ArticleTools ord={a.ord} path={a.path} title={law.title} url={`${SITE}/library/${law.slug}?article=${a.ord}`} />
                </div>
                <p className={styles.articleText} data-text data-content>{a.text.trim()}</p>
              </article>
            ))}
          </div>
          </SavedProvider>
        </div>
        <ScrollToArticle ord={article} />
      </main>
      <SiteFooter />
    </>
  );
}

/**
 * The law's legal status (#356). Only what an admin checked on the official source, or what the
 * official text says in its own footnotes; an unknown field says "not known", never a guess.
 */
function LegalStatus({ meta, t, tag }: { meta: LawMeta; t: T; tag: string }) {
  const d = (v: string | null | undefined) => (v ? formatDate(v, tag) : t("law.unknown"));
  const status = meta.legal_status ?? "unknown";
  return (
    <dl className={styles.legal} data-testid="law-status">
      <div><dt>{t("law.status")}</dt><dd data-status={status}>{t(`law.status.${status}` as Parameters<T>[0])}</dd></div>
      <div><dt>{t("law.ref")}</dt><dd>{meta.official_ref || t("law.unknown")}</dd></div>
      <div><dt>{t("law.adopted")}</dt><dd>{d(meta.adopted_on)}</dd></div>
      <div><dt>{t("law.effective")}</dt><dd>{d(meta.effective_on)}</dd></div>
      <div><dt>{t("law.lastAmended")}</dt><dd>{d(meta.last_amended_on)}</dd></div>
      {meta.amended_in_text_on && <div><dt>{t("law.amendedInText")}</dt><dd>{d(meta.amended_in_text_on)}</dd></div>}
      {(meta.repealed_articles ?? 0) > 0 && <div><dt>{t("law.repealedCount")}</dt><dd>{meta.repealed_articles}</dd></div>}
      <div><dt>{t("law.synced")}</dt><dd>{d(meta.synced_at)}</dd></div>
      <div><dt>{t("law.checked")}</dt><dd>{meta.meta_checked_at ? formatDate(meta.meta_checked_at, tag) : t("law.notChecked")}</dd></div>
      <p className={styles.legalNote}>{t("law.metaNote")}</p>
    </dl>
  );
}
