/** Word-level redline between two texts (#348): what was removed and what was added. */

export type Seg = { kind: "same" | "add" | "del"; text: string };

/** Words and the whitespace after them stay together, so the diff never splits "40 часов". */
function tokens(s: string): string[] {
  return s.match(/\s+|[^\s]+/g) ?? [];
}

const MAX_CELLS = 4_000_000; // ~2000 × 2000 tokens; beyond that fall back to a block diff

/** Longest-common-subsequence diff; merges neighbours of the same kind. */
/** Length of the shared start, backed off to a word boundary (never cut a word in half). */
function commonHead(a: string, b: string): number {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  while (head > 0 && /\S/.test(a[head - 1]!)) head--;
  return head;
}

function commonTail(a: string, b: string, head: number): number {
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  while (tail > 0 && /\S/.test(a[a.length - tail]!)) tail--;
  return tail;
}

export function diffWords(a: string, b: string): Seg[] {
  if (a === b) return a ? [{ kind: "same", text: a }] : [];
  // shared head and tail are cheap to strip and keep the table small
  const head = commonHead(a, b);
  const tail = commonTail(a, b, head);
  const out: Seg[] = [];
  if (head) out.push({ kind: "same", text: a.slice(0, head) });
  const x = tokens(a.slice(head, a.length - tail));
  const y = tokens(b.slice(head, b.length - tail));
  if (x.length * y.length > MAX_CELLS) {
    if (x.length) out.push({ kind: "del", text: x.join("") });
    if (y.length) out.push({ kind: "add", text: y.join("") });
  } else {
    out.push(...lcs(x, y));
  }
  if (tail) out.push({ kind: "same", text: a.slice(a.length - tail) });
  return merge(out);
}

function lcs(x: string[], y: string[]): Seg[] {
  const n = x.length, m = y.length;
  const w = m + 1;
  const t = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1]! + 1 : Math.max(t[(i + 1) * w + j]!, t[i * w + j + 1]!);
    }
  }
  const out: Seg[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) { out.push({ kind: "same", text: x[i]! }); i++; j++; }
    else if (t[(i + 1) * w + j]! >= t[i * w + j + 1]!) { out.push({ kind: "del", text: x[i]! }); i++; }
    else { out.push({ kind: "add", text: y[j]! }); j++; }
  }
  while (i < n) out.push({ kind: "del", text: x[i++]! });
  while (j < m) out.push({ kind: "add", text: y[j++]! });
  return out;
}

function merge(segs: Seg[]): Seg[] {
  const out: Seg[] = [];
  for (const s of segs) {
    const last = out.at(-1);
    if (last && last.kind === s.kind) last.text += s.text;
    else out.push({ ...s });
  }
  return out;
}

/** Counts for a version summary: words added and removed. */
export function diffStats(segs: Seg[]): { added: number; removed: number } {
  const words = (s: string) => (s.match(/\S+/g) ?? []).length;
  return {
    added: segs.filter((s) => s.kind === "add").reduce((n, s) => n + words(s.text), 0),
    removed: segs.filter((s) => s.kind === "del").reduce((n, s) => n + words(s.text), 0),
  };
}
