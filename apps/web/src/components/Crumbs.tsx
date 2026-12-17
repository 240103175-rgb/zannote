"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import styles from "./Crumbs.module.css";

const PREV = "zn.nav.prev";
const CUR = "zn.nav.cur";

/** Remembers the previous in-app page of this tab, so «←» can go back to it with its state. */
export function NavTracker() {
  const pathname = usePathname();
  useEffect(() => {
    try {
      const here = window.location.pathname + window.location.search;
      const cur = sessionStorage.getItem(CUR);
      if (cur && cur.split("?")[0] !== window.location.pathname) sessionStorage.setItem(PREV, cur);
      sessionStorage.setItem(CUR, here);
    } catch { /* storage may be blocked: «←» then uses its fallback */ }
  }, [pathname]);
  return null;
}

export type Crumb = { href?: string; label: string };

/**
 * «←» plus a clickable trail. «←» goes back in history when the previous page was ours (search,
 * filters, tabs and scroll come back with it), otherwise to `fallback`.
 */
export function Crumbs({ trail, fallback, testId = "crumbs" }: { trail: Crumb[]; fallback: string; testId?: string }) {
  const { t } = useT();
  const router = useRouter();
  const back = (e: React.MouseEvent) => {
    e.preventDefault();
    let prev: string | null = null;
    try { prev = sessionStorage.getItem(PREV); } catch { /* ignore */ }
    if (prev && window.history.length > 1) router.back();
    else router.push(fallback);
  };
  return (
    <nav className={styles.crumbs} aria-label={t("crumb.nav")} data-testid={testId} data-print="hide">
      <a href={fallback} onClick={back} className={styles.back} aria-label={t("crumb.back")} title={t("crumb.back")}
        data-testid={`${testId}-back`}>←</a>
      <ol>
        {trail.map((c, i) => (
          <li key={i}>
            {c.href && i < trail.length - 1 ? <Link href={c.href} data-content>{c.label}</Link> : <span aria-current="page" data-content>{c.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
