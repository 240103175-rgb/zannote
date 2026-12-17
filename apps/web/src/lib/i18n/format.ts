/**
 * Dates and numbers that look the same on the server and in every browser (#415).
 *
 * Some browsers ship without Kazakh locale data: there `toLocaleDateString("kk-KZ")` gives
 * "2026 M12 17" and `(1000).toLocaleString("kk-KZ")` gives "1,000", while the server (Node, full
 * ICU) writes "17 желтоқсан 2026" and "1 000". The page then hydrates with different text. For
 * Kazakh we therefore build the text ourselves; other languages use the browser as before.
 */

const KK_MONTHS = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];
const KK_SHORT = ["қаң.", "ақп.", "нау.", "сәу.", "мам.", "мау.", "шіл.", "там.", "қыр.", "қаз.", "қар.", "жел."];

const isKk = (tag: string) => tag.toLowerCase().startsWith("kk");

function kkNamed(d: Date, opts: Intl.DateTimeFormatOptions): string {
  const names = opts.month === "long" ? KK_MONTHS : KK_SHORT;
  const parts = [opts.day ? String(d.getDate()) : "", names[d.getMonth()] ?? "", opts.year ? String(d.getFullYear()) : ""];
  const time = opts.hour ? `, ${d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}` : "";
  return parts.filter(Boolean).join(" ") + time;
}

/** `toLocaleDateString` (or `toLocaleString` with `withTime`), safe for Kazakh. */
export function fmtDate(tag: string, value: Date | string | number, opts?: Intl.DateTimeFormatOptions, withTime = false): string {
  const d = value instanceof Date ? value : new Date(value);
  if (isKk(tag) && (opts?.month === "long" || opts?.month === "short")) return kkNamed(d, opts);
  // numeric dates (17.12.2026, 14:05) are written the same way in Kazakh and Russian
  const loc = isKk(tag) ? "ru-RU" : tag;
  return withTime ? d.toLocaleString(loc, opts) : d.toLocaleDateString(loc, opts);
}

/** Thousands with a space (1 000) in Kazakh, as in Russian; the browser's format otherwise. */
export function fmtNumber(tag: string, n: number): string {
  return n.toLocaleString(isKk(tag) ? "ru-RU" : tag).replace(/[\u00a0\u202f]/g, " ");
}
