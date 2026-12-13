"use client";

import { useEffect, useState } from "react";
import { setPrefs, usePrefs, type Theme } from "@/lib/prefs";
import { seasonFor } from "@/lib/season";
import styles from "./Prefs.module.css";

const THEMES: [Theme, string][] = [["light", "Светлая"], ["dark", "Тёмная"], ["system", "Авто"]];

/** Theme + seasonal decoration switches. Used in the header popover and on the account page. */
export function PrefsPanel() {
  const prefs = usePrefs();
  const [festive, setFestive] = useState(false);
  useEffect(() => setFestive(seasonFor(new Date()) === "newyear"), []);

  return (
    <div className={styles.panel}>
      <div className={styles.group} role="radiogroup" aria-label="Тема оформления">
        <span className={styles.label}>Тема</span>
        <div className={styles.segmented}>
          {THEMES.map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={prefs.theme === value}
              onClick={() => setPrefs({ theme: value })} data-testid={`theme-${value}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {festive && (
        <>
          <Toggle label="Снег на главной" checked={prefs.snow} onChange={(v) => setPrefs({ snow: v })} testId="pref-snow" />
          <Toggle label="Гирлянда в шапке" checked={prefs.garland} onChange={(v) => setPrefs({ garland: v })} testId="pref-garland" />
        </>
      )}
      <p className={styles.note}>Настройки хранятся только в этом браузере.</p>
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
