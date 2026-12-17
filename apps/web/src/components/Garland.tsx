"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { usePrefs } from "@/lib/prefs";
import { seasonFor } from "@/lib/season";
import styles from "./Garland.module.css";

const BULBS = 32;

/** Document workspaces stay plain: a contract under review is no place for decoration (#364). */
export function isWorkspace(path: string | null): boolean {
  return !!path && (path.startsWith("/app/n/") || path.startsWith("/app/contracts"));
}

/** A string of lights along the header's bottom edge, only during the New Year season,
 * unless the visitor switched it off, and never over a document workspace. */
export function Garland() {
  const [season, setSeason] = useState(false);
  const { garland } = usePrefs();
  const path = usePathname();
  useEffect(() => setSeason(seasonFor(new Date()) === "newyear"), []);
  if (!season || !garland || isWorkspace(path)) return null;
  return (
    <div className={styles.garland} aria-hidden="true" data-testid="garland">
      {Array.from({ length: BULBS }, (_, i) => (
        <span key={i} className={styles.bulb} style={{ "--i": i } as React.CSSProperties} />
      ))}
    </div>
  );
}
