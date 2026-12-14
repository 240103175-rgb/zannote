"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * A thin bar along the top edge from the click on an internal link until the next page renders,
 * so a slow network never looks like a dead click. It appears only after a short delay (CSS),
 * so instant navigations show nothing.
 */
export function NavProgress() {
  const path = usePathname();
  const [on, setOn] = useState(false);

  useEffect(() => { setOn(false); }, [path]);

  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setOn(false), 15_000); // a cancelled navigation must not leave it running
    return () => clearTimeout(t);
  }, [on]);

  useEffect(() => {
    // capture phase: Next's <Link> calls preventDefault in its own handler, before a bubble listener
    const onClick = (e: MouseEvent) => {
      const a = plainClickLink(e);
      if (a && leavesPage(a.href, window.location.href)) setOn(true);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return on ? <div className="nav-progress" aria-hidden="true" data-testid="nav-progress" /> : null;
}

/** The link a plain left click opens in this tab, if any (not new-tab, not a download). */
function plainClickLink(e: MouseEvent): HTMLAnchorElement | null {
  if (e.button !== 0 || hasModifier(e)) return null;
  const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
  if (!(a instanceof HTMLAnchorElement) || a.hasAttribute("download")) return null;
  return !a.target || a.target === "_self" ? a : null;
}

/** True when following href loads another page of this site (not an anchor on the same page). */
export function leavesPage(href: string, here: string): boolean {
  const to = new URL(href, here);
  const from = new URL(here);
  return to.origin === from.origin && to.pathname !== from.pathname;
}

function hasModifier(e: MouseEvent): boolean {
  return e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
}
