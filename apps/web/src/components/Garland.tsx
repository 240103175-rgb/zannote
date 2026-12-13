"use client";

import { useEffect, useState } from "react";
import { usePrefs } from "@/lib/prefs";
import { seasonFor } from "@/lib/season";
import styles from "./Garland.module.css";

const BULBS = 32;

/** A string of lights along the header's bottom edge, only during the New Year season
 * and unless the visitor switched it off. */
export function Garland() {
  const [season, setSeason] = useState(false);
  const { garland } = usePrefs();
  useEffect(() => setSeason(seasonFor(new Date()) === "newyear"), []);
  if (!season || !garland) return null;
  return (
    <div className={styles.garland} aria-hidden="true" data-testid="garland">
      {Array.from({ length: BULBS }, (_, i) => (
        <span key={i} className={styles.bulb} style={{ "--i": i } as React.CSSProperties} />
      ))}
    </div>
  );
}
