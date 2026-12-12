/**
 * Seasonal decorations. New Year runs from 1 December to 14 January (the "old New Year" is
 * celebrated in Kazakhstan too), then switches itself off — no deploy needed.
 * NEXT_PUBLIC_SEASON=newyear|off overrides the calendar (screenshots, tests).
 */
export type Season = "newyear" | null;

export function seasonFor(d: Date, override: string | undefined = process.env.NEXT_PUBLIC_SEASON): Season {
  if (override === "off") return null;
  if (override === "newyear") return "newyear";
  const month = d.getMonth();
  const day = d.getDate();
  return month === 11 || (month === 0 && day <= 14) ? "newyear" : null;
}

/** The year being welcomed: 2027 in December 2026, still 2027 in early January. */
export function comingYear(d: Date): number {
  return d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
}
