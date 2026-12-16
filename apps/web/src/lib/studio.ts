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
  kind: "all" | "clause" | "missing";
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

export function matches(f: StudioFinding, flt: StudioFilter): boolean {
  return sevOk(f, flt.severity)
    && (flt.decision === "all" || (f.decision ?? "open") === flt.decision)
    && (flt.kind === "all" || (f.kind ?? "clause") === flt.kind)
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
