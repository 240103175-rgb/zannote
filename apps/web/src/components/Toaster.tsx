"use client";

import { useEffect, useState } from "react";
import { TOAST_EVENT } from "@/lib/toast";
import styles from "./ui.module.css";

export function Toaster() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const on = (e: Event) => {
      setMsg((e as CustomEvent<string>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setMsg(null), 2600);
    };
    window.addEventListener(TOAST_EVENT, on);
    return () => { window.removeEventListener(TOAST_EVENT, on); clearTimeout(timer); };
  }, []);
  return msg ? <div className={styles.toast} role="status" data-testid="toast">{msg}</div> : null;
}
