/** Verdict and decision names shared by the studio (#273). Counters come from the API's `stats` (#364). */
export type Verdict = "conflict" | "compliant" | "not_covered" | "unchecked";
export type Decision = "open" | "accepted" | "dismissed" | "edited" | "deferred" | "verify";
