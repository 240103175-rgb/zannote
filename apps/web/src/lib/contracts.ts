/** Contracts dashboard helpers (#354): risk counts and sorting from what the API returned. */

export type ReviewRow = {
  created_at: string;
  title?: string | null;
  source_title: string;
  status: string;
  by_severity?: Record<string, number>;
  by_decision?: Record<string, number>;
  /** #364: the server's counters; preferred over counting here */
  stats?: { issues: number; issues_decided: number; critical: number };
};
export type ReviewSort = "date" | "name" | "risk" | "progress";

export function contractRisk(r: ReviewRow): { risks: number; critical: number } {
  if (r.stats) return { risks: r.stats.issues, critical: r.stats.critical };
  const sev = r.by_severity ?? {};
  const risks = ["critical", "high", "medium", "low"].reduce((n, k) => n + (sev[k] ?? 0), 0);
  return { risks, critical: sev.critical ?? 0 };
}

/** Share of findings with a decision; null when there is nothing to decide. */
export function decidedShare(r: ReviewRow): number | null {
  if (r.stats) return r.stats.issues ? r.stats.issues_decided / r.stats.issues : null;
  const dec = r.by_decision ?? {};
  const all = Object.values(dec).reduce((a, b) => a + b, 0);
  return all ? (all - (dec.open ?? 0)) / all : null;
}

const name = (r: ReviewRow) => (r.title ?? r.source_title).toLocaleLowerCase("ru");

export function sortReviews<R extends ReviewRow>(items: R[], by: ReviewSort): R[] {
  const out = [...items];
  if (by === "name") return out.sort((a, b) => name(a).localeCompare(name(b), "ru"));
  if (by === "risk") {
    return out.sort((a, b) => contractRisk(b).critical - contractRisk(a).critical || contractRisk(b).risks - contractRisk(a).risks);
  }
  if (by === "progress") return out.sort((a, b) => (decidedShare(a) ?? 2) - (decidedShare(b) ?? 2));
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
}
