"use client";

import { LANGS, LANG_NAME, LANG_SHORT } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/client";
import styles from "./LangSwitch.module.css";

/** Қаз / Рус / Eng (#323): always visible, one click, remembered in a cookie and the account. */
export function LangSwitch({ variant = "compact" }: { variant?: "compact" | "full" }) {
  const { lang, setLang, t } = useT();
  return (
    <div className={styles.switch} role="radiogroup" aria-label={t("lang.label")} data-variant={variant} data-testid="lang-switch">
      {LANGS.map((l) => (
        <button key={l} type="button" role="radio" aria-checked={lang === l} lang={l}
          title={LANG_NAME[l]} aria-label={LANG_NAME[l]} onClick={() => lang !== l && setLang(l)}
          data-testid={`lang-${l}`}>
          {variant === "full" ? LANG_NAME[l] : LANG_SHORT[l]}
        </button>
      ))}
    </div>
  );
}
