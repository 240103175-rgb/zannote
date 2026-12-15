import type { MetadataRoute } from "next";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

/** Public, indexable pages. Shared answers (/a/…) are linked from where they are shared. */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages: [string, number][] = [["/", 1], ["/pricing", 0.8], ["/library", 0.8], ["/register", 0.6], ["/login", 0.3], ["/terms", 0.2], ["/privacy", 0.2]];
  return pages.map(([path, priority]) => ({ url: `${SITE}${path}`, changeFrequency: "monthly", priority }));
}
