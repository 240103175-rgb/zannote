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
  return scored.map((s) => ({ text: s.text, hit: best >= 3 && s.score === best }));
}
