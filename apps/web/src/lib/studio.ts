/** Pure helpers of the Contract Intelligence Studio (#348): order, filters, document spans. */

import type { Decision, Verdict } from "./findings";

export type Severity = "critical" | "high" | "medium" | "low" | "none" | "info" | "verify";
export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "none", "info", "verify"];
/** Severities that mean "this needs your attention". */
export const RISKS: Severity[] = ["critical", "high", "medium", "low"];

export type StudioFinding = {
  id: string;
  ord: number;
  path: string;
  kind?: "clause" | "missing";
  verdict: Verdict;
  severity?: string | null;
  category?: string | null;
  decision?: Decision | null;
  clause_text: string;
  char_start: number;
  char_end: number;
  suggestion?: string | null;
  note?: string | null;
  quote?: string | null;
  bookmarked?: boolean;
};

export function sevOf(f: StudioFinding): Severity {
  const s = f.severity as Severity | null | undefined;
  if (s && SEVERITIES.includes(s)) return s;
  if (f.verdict === "conflict") return "high";
  return f.verdict === "compliant" ? "none" : f.verdict === "unchecked" ? "verify" : "info";
}

const RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3, verify: 4, info: 5, none: 6 };

/** Most severe first, then in document order; missing provisions after the clauses of a rank. */
export function byRisk<F extends StudioFinding>(items: F[]): F[] {
  return [...items].sort((a, b) => RANK[sevOf(a)] - RANK[sevOf(b)] || a.ord - b.ord);
}

export type StudioFilter = {
  q: string;
  severity: "all" | "risks" | Severity;
  decision: "all" | Decision;
  kind: "all" | "clause" | "missing" | "bookmarked";
};
export const ALL: StudioFilter = { q: "", severity: "all", decision: "all", kind: "all" };

const norm = (s: string) => s.toLocaleLowerCase("ru").replace(/ё/g, "е");

function sevOk(f: StudioFinding, want: StudioFilter["severity"]): boolean {
  const sev = sevOf(f);
  if (want === "risks") return RISKS.includes(sev);
  return want === "all" || sev === want;
}

function textOk(f: StudioFinding, q: string): boolean {
  if (!q.trim()) return true;
  const hay = norm([f.path, f.clause_text, f.suggestion, f.note, f.category].filter(Boolean).join(" "));
  return norm(q).split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

function kindOk(f: StudioFinding, kind: StudioFilter["kind"]): boolean {
  if (kind === "bookmarked") return !!f.bookmarked;
  return kind === "all" || (f.kind ?? "clause") === kind;
}

export function matches(f: StudioFinding, flt: StudioFilter): boolean {
  return sevOk(f, flt.severity)
    && (flt.decision === "all" || (f.decision ?? "open") === flt.decision)
    && kindOk(f, flt.kind)
    && textOk(f, flt.q);
}

/** Decided = anything but "open"; progress counts only findings that need a decision. */
export function progress(items: StudioFinding[]): { decided: number; total: number } {
  const need = items.filter((f) => RISKS.includes(sevOf(f)) || f.kind === "missing");
  return { decided: need.filter((f) => (f.decision ?? "open") !== "open").length, total: need.length };
}

export function severityCounts(items: StudioFinding[]): Record<Severity, number> {
  const out = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<Severity, number>;
  for (const f of items) out[sevOf(f)]++;
  return out;
}

export type Span = { text: string; start: number; finding?: StudioFinding };

/**
 * The document cut into plain text and clause spans, so the center panel can draw every clause
 * that has a finding as a clickable highlight. Overlapping or broken offsets are skipped.
 */
export function spans(text: string, items: StudioFinding[]): Span[] {
  const marks = items
    .filter((f) => (f.kind ?? "clause") === "clause" && f.char_end > f.char_start && f.char_end <= text.length)
    .sort((a, b) => a.char_start - b.char_start);
  const out: Span[] = [];
  let at = 0;
  for (const f of marks) {
    if (f.char_start < at) continue;
    if (f.char_start > at) out.push({ text: text.slice(at, f.char_start), start: at });
    out.push({ text: text.slice(f.char_start, f.char_end), start: f.char_start, finding: f });
    at = f.char_end;
  }
  if (at < text.length) out.push({ text: text.slice(at), start: at });
  return out;
}

/** The next / previous finding in the list order, wrapping around (keyboard j / k). */
export function step<F extends { id: string }>(list: F[], id: string | null, dir: 1 | -1): F | null {
  if (list.length === 0) return null;
  const i = list.findIndex((f) => f.id === id);
  if (i === -1) return list[dir === 1 ? 0 : list.length - 1]!;
  return list[(i + dir + list.length) % list.length]!;
}

export type Heat = { section: string; sev: Severity; risks: number; total: number; firstId: string };

/**
 * The risk heatmap: one cell per section of the contract ("2. Рабочее время"), coloured by its
 * worst finding, in document order. Built only from stored findings.
 */
export function heat(items: StudioFinding[]): Heat[] {
  const out = new Map<string, Heat>();
  const clauses = items.filter((f) => (f.kind ?? "clause") === "clause").sort((a, b) => a.ord - b.ord);
  for (const f of clauses) {
    const section = f.path.split(" > ")[0] || f.path;
    const sev = sevOf(f);
    const cell = out.get(section) ?? { section, sev, risks: 0, total: 0, firstId: f.id };
    if (RANK[sev] < RANK[cell.sev]) { cell.sev = sev; cell.firstId = f.id; }
    cell.total++;
    if (RISKS.includes(sev)) cell.risks++;
    out.set(section, cell);
  }
  return [...out.values()];
}

export type Overall = "critical" | "high" | "moderate" | "low" | "none";

/**
 * The overall label shown on the overview. The rule is stated on screen: the worst open risk
 * decides it. It is a reading aid, not a measure of legal safety.
 */
export function overall(items: StudioFinding[]): Overall {
  const open = items.filter((f) => (f.decision ?? "open") === "open" || f.decision === "verify" || f.decision === "deferred");
  const sevs = new Set(open.map(sevOf));
  if (sevs.has("critical")) return "critical";
  if (sevs.has("high")) return "high";
  if (sevs.has("medium") || open.some((f) => f.kind === "missing")) return "moderate";
  return sevs.has("low") ? "low" : "none";
}

/** Where `q` occurs in `text` (case-insensitive, ё = е), for the in-document search. */
export function hits(text: string, q: string): [number, number][] {
  const needle = norm(q.trim());
  if (needle.length < 2) return [];
  const hay = norm(text);
  const out: [number, number][] = [];
  for (let i = hay.indexOf(needle); i !== -1 && out.length < 500; i = hay.indexOf(needle, i + needle.length)) {
    out.push([i, i + needle.length]);
  }
  return out;
}

export type Piece = { text: string; start: number; tag?: "hit" | "quote" };

/**
 * Cut a piece of the document that starts at `offset` by absolute ranges (search hits, the
 * quoted wording of a finding). Ranges must not overlap; the first one listed wins.
 */
export function cut(text: string, offset: number, ranges: { from: number; to: number; tag: "hit" | "quote" }[]): Piece[] {
  const end = offset + text.length;
  const inside = ranges
    .filter((r) => r.to > offset && r.from < end)
    .map((r) => ({ ...r, from: Math.max(r.from, offset), to: Math.min(r.to, end) }))
    .sort((a, b) => a.from - b.from);
  const out: Piece[] = [];
  let at = offset;
  for (const r of inside) {
    if (r.from < at) continue;
    if (r.from > at) out.push({ text: text.slice(at - offset, r.from - offset), start: at });
    out.push({ text: text.slice(r.from - offset, r.to - offset), start: r.from, tag: r.tag });
    at = r.to;
  }
  if (at < end) out.push({ text: text.slice(at - offset), start: at });
  return out;
}

/** The quoted wording of a finding as absolute offsets in the document, if it is really there. */
export function quoteRange(f: StudioFinding): { from: number; to: number } | null {
  const q = f.quote?.trim();
  if (!q || (f.kind ?? "clause") !== "clause") return null;
  const i = f.clause_text.indexOf(q);
  return i === -1 ? null : { from: f.char_start + i, to: f.char_start + i + q.length };
}

/** Other findings about the same subject (category), most severe first. */
export function related<F extends StudioFinding>(f: F, all: F[], max = 4): F[] {
  if (!f.category || f.category === "other") return [];
  return byRisk(all.filter((x) => x.id !== f.id && x.category === f.category)).slice(0, max);
}

/** #404 sequential review: the next undecided finding after `id`, wrapping around; null when none. */
export function nextOpen<F extends { id: string; decision: string }>(list: F[], id: string | null): F | null {
  const i = list.findIndex((f) => f.id === id);
  for (let k = 1; k <= list.length; k++) {
    const f = list[(i + k + list.length) % list.length]!;
    if (f.id !== id && f.decision === "open") return f;
  }
  return null;
}
