/**
 * Acquisition funnel (#284): the first visit of this browser, with the UTM tags of its link.
 * The id is random and stays in localStorage; a signup sends it along, so we can count which
 * link brought people. Nothing personal is sent, and only the first visit is ever reported.
 */
const ID_KEY = "zn_visitor";
const SENT_KEY = "zn_visit_sent";
const MAX = 64; // the API's limit

export type VisitTags = { utm_source: string | null; utm_campaign: string | null; utm_content: string | null };

/** Tags of the link. A public answer page without a tag is our own growth loop: name it. */
export function visitTags(path: string, search: string): VisitTags {
  const q = new URLSearchParams(search);
  const tag = (k: string) => q.get(k)?.trim().slice(0, MAX) || null;
  return {
    utm_source: tag("utm_source") ?? (path.startsWith("/a/") ? "public_answer" : null),
    utm_campaign: tag("utm_campaign"),
    utm_content: tag("utm_content"),
  };
}

/** Automated browsers (load tests, audits) and people who opted out of tracking are not counted. */
export function mayCount(nav: { webdriver?: boolean; globalPrivacyControl?: boolean }): boolean {
  return !nav.webdriver && !nav.globalPrivacyControl;
}

/** Storage can be blocked (private mode): then there is simply no id. */
export function storedVisitor(): string | null {
  try {
    return localStorage.getItem(ID_KEY);
  } catch {
    return null;
  }
}

/** Report the first visit once; a failed request is retried on the next page load. */
export async function reportVisit(send: (visitorId: string, tags: VisitTags) => Promise<boolean>): Promise<void> {
  if (!mayCount(navigator as Navigator & { globalPrivacyControl?: boolean })) return;
  try {
    if (localStorage.getItem(SENT_KEY)) return;
    const id = localStorage.getItem(ID_KEY) ?? crypto.randomUUID();
    localStorage.setItem(ID_KEY, id);
    if (await send(id, visitTags(location.pathname, location.search))) localStorage.setItem(SENT_KEY, "1");
  } catch {
    // no storage: nothing to count
  }
}
