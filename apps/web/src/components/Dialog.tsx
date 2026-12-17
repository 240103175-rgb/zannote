"use client";

import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/client";
import styles from "./ui.module.css";

/** Modal dialog: Esc and backdrop click close it, focus moves inside on open. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const { t } = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLElement>("input, button:not([data-close]), select, textarea")?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className={styles.backdrop} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className={styles.dialogHead}>
          <h2>{title}</h2>
          <button type="button" className={styles.close} onClick={onClose} aria-label={t("common.close")} data-close>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
