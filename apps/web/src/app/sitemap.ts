import type { MetadataRoute } from "next";
import { sitemapEntries } from "@/lib/seo";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// always current: a law added to the library is listed at once; crawlers fetch this rarely
export const dynamic = "force-dynamic";

/** Static pages and every ready law (#369). Shared answers (/a/…) are linked from where they are shared. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let laws: { slug: string; ready: boolean }[] = [];
  try {
    const r = await fetch(`${API}/v1/library`, { cache: "no-store" });
    if (r.ok) laws = ((await r.json()) as { items: { slug: string; ready: boolean }[] }).items;
  } catch {
    // the API is down: the static pages are still worth listing
  }
  return sitemapEntries(SITE, laws);
}
