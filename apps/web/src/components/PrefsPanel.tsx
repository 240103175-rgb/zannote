"use client";

import { useEffect, useState } from "react";
import { setPrefs, usePrefs, type Theme } from "@/lib/prefs";
import { seasonFor } from "@/lib/season";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import styles from "./Prefs.module.css";

const THEMES: [Theme, Key][] = [["light", "prefs.light"], ["dark", "prefs.dark"], ["system", "prefs.system"]];

/** Theme + seasonal decoration switches. Used in the header popover and on the account page. */
export function PrefsPanel() {
  const { t } = useT();
  const prefs = usePrefs();
  const [festive, setFestive] = useState(false);
  useEffect(() => setFestive(seasonFor(new Date()) === "newyear"), []);

  return (
    <div className={styles.panel}>
      <div className={styles.group} role="radiogroup" aria-label={t("prefs.themeLabel")}>
        <span className={styles.label}>{t("prefs.theme")}</span>
        <div className={styles.segmented}>
          {THEMES.map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={prefs.theme === value}
              onClick={() => setPrefs({ theme: value })} data-testid={`theme-${value}`}>
              {t(label)}
            </button>
          ))}
        </div>
      </div>
      {festive && (
        <>
          <Toggle label={t("prefs.snow")} checked={prefs.snow} onChange={(v) => setPrefs({ snow: v })} testId="pref-snow" />
          <Toggle label={t("prefs.garland")} checked={prefs.garland} onChange={(v) => setPrefs({ garland: v })} testId="pref-garland" />
        </>
      )}
      <p className={styles.note}>{t("prefs.note")}</p>
    </div>
  );
}

function Toggle({ label, checked, onChange, testId }: {
  label: string; checked: boolean; onChange: (v: boolean) => void; testId: string;
}) {
  return (
    <label className={styles.toggle}>
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
      <i aria-hidden="true" />
    </label>
  );
}
