/** Saved law articles (#294): links back to the article and grouping by law. */
import type { SavedArticle } from "./api/client";

export const SAVED_PAGE = "/library/saved";

/** Opens the article in the law and keeps a way back to the saved list. */
export function savedHref(s: Pick<SavedArticle, "law_slug" | "ord">): string {
  const q = new URLSearchParams({ article: String(s.ord), from: SAVED_PAGE });
  return `/library/${encodeURIComponent(s.law_slug)}?${q}`;
}

export type LawGroup = { slug: string; title: string; items: SavedArticle[] };

/** Laws in the order their newest saved article was saved; articles in reading order. */
export function groupByLaw(items: SavedArticle[]): LawGroup[] {
  const groups = new Map<string, LawGroup>();
  for (const s of items) {
    const g = groups.get(s.law_slug) ?? { slug: s.law_slug, title: s.law_title, items: [] };
    g.items.push(s);
    groups.set(s.law_slug, g);
  }
  for (const g of groups.values()) g.items.sort((a, b) => a.ord - b.ord);
  return [...groups.values()];
}

/** The last part of "Глава 6 > Статья 68. …", which is what a lawyer calls the article. */
export function articleLabel(path: string): string {
  return path.split(" > ").at(-1) ?? path;
}
