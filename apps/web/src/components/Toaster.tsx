"use client";

import { useEffect, useState } from "react";
import { TOAST_EVENT, type ToastDetail } from "@/lib/toast";
import styles from "./ui.module.css";

export function Toaster() {
  const [t, setT] = useState<ToastDetail | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const on = (e: Event) => {
      const d = (e as CustomEvent<ToastDetail | string>).detail;
      const next = typeof d === "string" ? { message: d } : d;
      setT(next);
      clearTimeout(timer);
      // an undo needs time to be read and pressed
      timer = setTimeout(() => setT(null), next.action ? 7000 : 2600);
    };
    window.addEventListener(TOAST_EVENT, on);
    return () => { window.removeEventListener(TOAST_EVENT, on); clearTimeout(timer); };
  }, []);
  if (!t) return null;
  return (
    <div className={styles.toast} role="status" data-testid="toast">
      <span>{t.message}</span>
      {t.action && (
        <button type="button" className={styles.toastAction} data-testid="toast-action"
          onClick={() => { const a = t.action; setT(null); void a?.run(); }}>
          {t.action.label}
        </button>
      )}
    </div>
  );
}
