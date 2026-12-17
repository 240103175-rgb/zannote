/** Helpers for reading laws from the built-in library (#270). Pure; unit-tested. */

export type LawArticle = { ord: number; path: string; text: string; repealed?: boolean; amended_on?: string | null };
export type TocArticle = { ord: number; label: string };
export type TocChapter = { label: string; articles: TocArticle[] };

const ARTICLE = /^(Статья\s+\d+(?:-\d+)?|\d+(?:-\d+)?-бап)/;

/** "Глава 6 > Статья 68 > п. 1" → chapter "Глава 6", article "Статья 68". */
export function splitPath(path: string): { chapter: string; article: string } {
  const parts = path.split(" > ");
  const article = parts.find((p) => ARTICLE.test(p)) ?? parts.at(-1) ?? path;
  const chapter = parts.length > 1 && parts[0] !== article ? parts[0]! : "";
  return { chapter, article };
}

/** Table of contents: chapters in reading order, each article once (its first fragment). */
export function buildToc(articles: LawArticle[]): TocChapter[] {
  const out: TocChapter[] = [];
  const seen = new Set<string>();
  for (const a of articles) {
    const { chapter, article } = splitPath(a.path);
    const key = `${chapter}|${article}`;
    if (seen.has(key)) continue;
    seen.add(key);
    let ch = out.at(-1);
    if (!ch || ch.label !== chapter) out.push((ch = { label: chapter, articles: [] }));
    // the article heading line, e.g. "Статья 68. Нормальная продолжительность рабочего времени"
    const first = a.text.trim().split("\n")[0] ?? "";
    const label = first.startsWith(article) ? first.slice(0, 120) : article;
    ch.articles.push({ ord: a.ord, label });
  }
  return out;
}

/** "Трудовой кодекс РК" → "ТК РК": the short name used in a citation. */
export function shortLaw(title: string): string {
  const known: [RegExp, string][] = [
    [/^Трудовой кодекс/i, "ТК РК"], [/^Гражданский кодекс.*Общая/i, "ГК РК (Общая часть)"],
    [/^Гражданский кодекс.*Особенная/i, "ГК РК (Особенная часть)"], [/^Кодекс об административных/i, "КоАП РК"],
  ];
  return known.find(([re]) => re.test(title))?.[1] ?? title;
}

export function citation(title: string, path: string, text: string, url: string): string {
  const { article } = splitPath(path);
  const point = path.split(" > ").slice(path.split(" > ").indexOf(article) + 1).join(", ");
  const where = [shortLaw(title), article, point].filter(Boolean).join(", ");
  return `«${text.trim()}»\n— ${where}. Источник: ${url}`;
}

/** Split a search snippet with «‹match›» markers into plain and highlighted parts. */
export function snippetParts(snippet: string): { text: string; hit: boolean }[] {
  return snippet.split(/(«‹.*?›»)/).filter(Boolean).map((s) =>
    s.startsWith("«‹") && s.endsWith("›»") ? { text: s.slice(2, -2), hit: true } : { text: s, hit: false });
}

/** A law added to the library as text has no adilet link; its notebook copy carries this uri. */
export const LIBRARY_URI = "library:";

/** The uri a notebook copy of a library law has: its adilet link, or `library:<slug>`. */
export function lawUri(law: { slug: string; url: string }): string {
  return law.url || `${LIBRARY_URI}${law.slug}`;
}

/** True for a law (from adilet or the library), false for the user's own document. */
export function isLawSource(s: { kind: string; uri: string | null }): boolean {
  return s.kind === "adilet" || (s.uri ?? "").startsWith(LIBRARY_URI);
}
