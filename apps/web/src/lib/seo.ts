import type { Metadata } from "next";

/** One place for link-preview fields: Next replaces (not merges) a page's `openGraph`. */
export function sharePreview(p: { title: string; description?: string; type?: "website" | "article" }): Pick<Metadata, "openGraph" | "twitter"> {
  const images = [{ url: "/og.jpg", width: 1200, height: 630, alt: "ZanNote: договор с пометками и ссылками на статьи закона" }];
  return {
    openGraph: { type: p.type ?? "website", siteName: "ZanNote", locale: "ru_RU", title: p.title, description: p.description, images },
    twitter: { card: "summary_large_image", title: p.title, description: p.description, images },
  };
}

// ---- #369: canonical URLs, sitemap entries and structured data ------------------------------

/** The canonical URL of a page: its path without query string (metadataBase makes it absolute). */
export function canonical(path: string): { canonical: string } {
  return { canonical: path.split(/[?#]/)[0] || "/" };
}

type SitemapEntry = { url: string; lastModified?: string; changeFrequency: "weekly" | "monthly"; priority: number };
const STATIC_PAGES: [string, number][] = [
  ["/", 1], ["/pricing", 0.8], ["/library", 0.8], ["/register", 0.6], ["/login", 0.3], ["/terms", 0.2], ["/privacy", 0.2],
];

/** Static pages plus every ready law of the library (the pages people find through search). */
export function sitemapEntries(site: string, laws: { slug: string; ready: boolean; synced_at?: string | null }[]): SitemapEntry[] {
  const pages: SitemapEntry[] = STATIC_PAGES.map(([path, priority]) => ({ url: `${site}${path}`, changeFrequency: "monthly", priority }));
  const lawPages: SitemapEntry[] = laws.filter((l) => l.ready).map((l) => ({
    url: `${site}/library/${encodeURIComponent(l.slug)}`,
    ...(l.synced_at ? { lastModified: l.synced_at } : {}),
    changeFrequency: "weekly",
    priority: 0.7,
  }));
  return [...pages, ...lawPages];
}

/** Serialise for <script type="application/ld+json">: `<` is escaped, so no value can close the tag. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function organizationJsonLd(site: string) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": `${site}/#org`, name: "ZanNote", url: site, logo: `${site}/icon.svg` },
      {
        "@type": "WebSite", "@id": `${site}/#site`, name: "ZanNote", url: site, inLanguage: ["ru", "kk", "en"],
        publisher: { "@id": `${site}/#org` },
        potentialAction: { "@type": "SearchAction", target: `${site}/library?q={search_term_string}`, "query-input": "required name=search_term_string" },
      },
    ],
  };
}

type LawForLd = {
  slug: string; title: string; summary: string; url: string;
  meta?: { official_ref?: string | null; adopted_on?: string | null; last_amended_on?: string | null; legal_status?: string };
};
const LEGAL_FORCE: Record<string, string> = { in_force: "InForce", repealed: "NotInForce" };

/** A law page as schema.org Legislation; unknown facts are left out rather than guessed. */
export function lawJsonLd(site: string, law: LawForLd): Record<string, unknown> {
  const m = law.meta ?? {};
  const force = m.legal_status ? LEGAL_FORCE[m.legal_status] : undefined;
  return {
    "@context": "https://schema.org",
    "@type": "Legislation",
    name: law.title,
    url: `${site}/library/${encodeURIComponent(law.slug)}`,
    inLanguage: "ru",
    legislationJurisdiction: "KZ",
    ...(law.summary ? { description: law.summary } : {}),
    ...(m.official_ref ? { legislationIdentifier: m.official_ref } : {}),
    ...(m.adopted_on ? { legislationDate: m.adopted_on } : {}),
    ...(m.last_amended_on ? { dateModified: m.last_amended_on } : {}),
    ...(force ? { legislationLegalForce: force } : {}),
    ...(law.url ? { isBasedOn: law.url } : {}),
  };
}
