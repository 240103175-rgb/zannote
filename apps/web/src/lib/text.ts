import { makeT, type T } from "./i18n/core";

const RU = makeT("ru");

export const ROLE_RU: Record<string, string> = { owner: "владелец", editor: "редактор", viewer: "читатель" };

/** Russian plural: plural(5, "источник", "источника", "источников") -> "5 источников" */
export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  const word = m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
  return `${n} ${word}`;
}

const STEM = (w: string) => w.toLowerCase().slice(0, 6);
const WORDS = /[\p{L}\d]+/gu;

/** Split a chunk into [text, highlighted] segments: sentences sharing >=3 stems with `claim`. */
export function highlightSupport(chunk: string, claim: string): { text: string; hit: boolean }[] {
  const claimStems = new Set((claim.match(WORDS) ?? []).filter((w) => w.length > 3).map(STEM));
  const pieces = chunk.split(/((?<=[\p{L})][.;:])[ \t]+|\n+)/u);
  const parts: string[] = [];
  for (let i = 0; i < pieces.length; i += 2) parts.push((pieces[i] ?? "") + (pieces[i + 1] ?? ""));
  const scored = parts.map((p) => ({
    text: p,
    score: new Set((p.match(WORDS) ?? []).filter((w) => w.length > 3).map(STEM).filter((s) => claimStems.has(s))).size,
  }));
  const best = Math.max(0, ...scored.map((s) => s.score));
  // the line break after a sentence stays outside the highlighter, or it paints an empty line
  return scored.flatMap((s) => {
    if (!(best >= 3 && s.score === best)) return [{ text: s.text, hit: false }];
    const body = s.text.trimEnd();
    const tail = s.text.slice(body.length);
    return tail ? [{ text: body, hit: true }, { text: tail, hit: false }] : [{ text: body, hit: true }];
  });
}

/** "Трудовой кодекс Республики Казахстан" -> "ТК РК" for compact citation chips. */
export function shortTitle(t: string): string {
  return t.replace(/Трудовой кодекс( Республики Казахстан| РК)?/i, "ТК РК")
    .replace(/Налоговый кодекс( Республики Казахстан| РК)?/i, "НК РК")
    .replace(/Гражданский кодекс( Республики Казахстан| РК)?/i, "ГК РК").slice(0, 40);
}

/** Split a clause into [before, quote, after] so the violating words can be marked. */
export function splitQuote(text: string, quote: string | null | undefined): { text: string; hit: boolean }[] {
  if (!quote) return [{ text, hit: false }];
  const i = text.toLowerCase().indexOf(quote.toLowerCase());
  if (i < 0) return [{ text, hit: false }];
  return [
    { text: text.slice(0, i), hit: false },
    { text: text.slice(i, i + quote.length), hit: true },
    { text: text.slice(i + quote.length), hit: false },
  ].filter((s) => s.text);
}

/** Plain-text version of an answer for the clipboard: each sentence followed by its sources. */
export function answerToText(a: {
  question: string;
  sentences: { text: string; citations: { source_title: string; path: string }[] }[];
}, t: T = RU): string {
  const lines = a.sentences.map((s) => {
    const refs = s.citations.map((c) => `${c.source_title}, ${c.path}`).join("; ");
    return refs ? `${s.text} [${refs}]` : s.text;
  });
  return `${t("ans.textQuestion")}: ${a.question}\n\n${lines.join("\n")}\n\n— ${t("ans.textFooter")}`;
}

/** The API cuts citation snippets at this many characters. */
export const SNIPPET_LIMIT = 240;

/** A citation snippet for display: a cut-off one ends on a whole word plus "…", a complete one stays as is. */
export function excerpt(snippet: string, limit = SNIPPET_LIMIT): string {
  const text = snippet.trim();
  if (snippet.length < limit) return text;
  const space = text.lastIndexOf(" ");
  const body = space > limit * 0.6 ? text.slice(0, space) : text;
  return `${body.replace(/[\s,;:—–-]+$/u, "")}…`;
}
