/** Filtering contract-review findings by verdict and by the user's decision (#273). */

import { plural } from "./text";

export type Verdict = "conflict" | "compliant" | "not_covered" | "unchecked";
export type Decision = "open" | "accepted" | "dismissed";
export type VerdictFilter = "all" | Verdict;
export type DecisionFilter = "all" | Decision;
export type Filters = { verdict: VerdictFilter; decision: DecisionFilter };

type Item = { verdict: Verdict; decision?: Decision | null };

export const NO_FILTERS: Filters = { verdict: "all", decision: "all" };

const VERDICTS: VerdictFilter[] = ["all", "conflict", "not_covered", "compliant", "unchecked"];
const DECISIONS: DecisionFilter[] = ["all", "open", "accepted", "dismissed"];

export const VERDICT_FILTER_RU: Record<VerdictFilter, string> = {
  all: "Все пункты",
  conflict: "Нарушения",
  not_covered: "Нормы нет",
  compliant: "Соответствуют",
  unchecked: "Не проверены",
};

export const DECISION_FILTER_RU: Record<DecisionFilter, string> = {
  all: "Любой статус",
  open: "Не разобраны",
  accepted: "Приняты",
  dismissed: "Отклонены",
};

const decisionOf = (f: Item): Decision => f.decision ?? "open";

export function applyFilters<T extends Item>(items: T[], f: Filters): T[] {
  return items.filter((x) =>
    (f.verdict === "all" || x.verdict === f.verdict) && (f.decision === "all" || decisionOf(x) === f.decision));
}

/** How many findings each filter value would show, given the other filter as it is. */
export function filterCounts(items: Item[], f: Filters): { verdict: Record<VerdictFilter, number>; decision: Record<DecisionFilter, number> } {
  const verdict = Object.fromEntries(VERDICTS.map((v) => [v, applyFilters(items, { ...f, verdict: v }).length])) as Record<VerdictFilter, number>;
  const decision = Object.fromEntries(DECISIONS.map((d) => [d, applyFilters(items, { ...f, decision: d }).length])) as Record<DecisionFilter, number>;
  return { verdict, decision };
}

/** Filters from the page URL (`?show=conflict&status=open`); unknown values mean "all". */
export function readFilters(search: string): Filters {
  const q = new URLSearchParams(search);
  const v = q.get("show") as VerdictFilter | null;
  const d = q.get("status") as DecisionFilter | null;
  return { verdict: v && VERDICTS.includes(v) ? v : "all", decision: d && DECISIONS.includes(d) ? d : "all" };
}

/** The URL query with the filters merged in; other parameters (tab, review) are kept. */
export function writeFilters(search: string, f: Filters): string {
  const q = new URLSearchParams(search);
  for (const [key, value] of [["show", f.verdict], ["status", f.decision]] as const) {
    if (value === "all") q.delete(key);
    else q.set(key, value);
  }
  return q.size ? `?${q}` : "";
}

export const VERDICT_OPTIONS = VERDICTS;
export const DECISION_OPTIONS = DECISIONS;

type Counts = { clause_total: number; conflicts: number; unchecked: number };

/** How many clauses really got a verdict: an unanswered clause is not a checked one (#303). */
export function checkedCount({ clause_total, unchecked }: Counts): string {
  const checked = clause_total - unchecked;
  if (unchecked === 0) return plural(checked, "пункт проверен", "пункта проверено", "пунктов проверено");
  return `проверено пунктов: ${checked} из ${clause_total}`;
}

export function reviewHeadline({ conflicts, unchecked }: Counts): string {
  if (conflicts > 0) {
    return `${plural(conflicts, "пункт противоречит", "пункта противоречат", "пунктов противоречат")} закону`;
  }
  return unchecked > 0 ? "В проверенных пунктах противоречий не найдено" : "Противоречий с законом не найдено";
}
