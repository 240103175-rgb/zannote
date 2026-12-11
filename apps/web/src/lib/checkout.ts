/** Only our own origin (fake checkout) or Polar's hosted checkout — never an arbitrary URL. */
export function safeCheckoutUrl(raw: string, origin: string): string | null {
  try {
    const u = new URL(raw, origin);
    if (u.origin === origin) return u.href;
    if (u.protocol === "https:" && (u.hostname === "polar.sh" || u.hostname.endsWith(".polar.sh"))) return u.href;
  } catch {
    /* malformed */
  }
  return null;
}
