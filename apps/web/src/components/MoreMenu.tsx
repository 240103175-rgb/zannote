"use client";

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { useT } from "@/lib/i18n/client";
import styles from "./MoreMenu.module.css";

export type MoreItem = {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  testId?: string;
};

/** Lets a row open the menu itself, e.g. on right-click. */
export type MoreMenuHandle = { open: () => void };

/**
 * «⋯» menu for secondary actions (rename, copy link, delete…).
 * Keyboard: Enter/Space/↓ open and focus the first item, ↑/↓/Home/End move,
 * Escape closes and gives focus back to the button, Tab closes.
 */
export function MoreMenu({ name, items, testId, ref, trigger }: {
  name: string; items: MoreItem[]; testId?: string; ref?: Ref<MoreMenuHandle>;
  /** A visible label instead of «⋯» (e.g. «Экспорт ▾»); `name` then labels the menu itself. */
  trigger?: React.ReactNode;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  // fixed to the viewport, so a scrolling side panel cannot clip it; null until measured
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const entries = () => Array.from(list.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]") ?? []);
  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  }, []);

  useImperativeHandle(ref, () => ({ open: () => setOpen(true) }), []);

  // measured before paint: under the button, right edges aligned, kept inside the viewport
  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const b = button.current?.getBoundingClientRect();
    const m = list.current?.getBoundingClientRect();
    if (!b || !m) return;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const left = Math.min(Math.max(8, b.right - m.width), vw - m.width - 8);
    const below = b.bottom + 6;
    const top = below + m.height > vh - 8 && b.top - m.height - 6 > 8 ? b.top - m.height - 6 : below;
    setPos({ top, left });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    entries()[0]?.focus();
    const onDoc = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    // only a scroll that moves the button (page or an ancestor) closes it; a panel scrolling elsewhere does not
    const onMove = (e: Event) => {
      const t = e.target;
      if (e.type === "resize" || (t instanceof Node && button.current && t.contains(button.current))) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open]);

  const onListKey = (e: React.KeyboardEvent) => {
    const all = entries();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const go = (i: number) => { e.preventDefault(); all[(i + all.length) % all.length]?.focus(); };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(all.length - 1);
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === "Tab") close(false);
  };

  const onButtonKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); }
  };

  if (items.length === 0) return null;
  return (
    <div className={styles.box} ref={box}>
      <button type="button" ref={button} className={trigger ? `btn btn-quiet ${styles.wide}` : styles.trigger}
        aria-haspopup="menu" aria-expanded={open}
        aria-label={trigger ? undefined : t("more.label", { name })} title={trigger ? undefined : t("more.label", { name })}
        onClick={() => setOpen((o) => !o)} onKeyDown={onButtonKey} data-testid={testId}>
        {trigger ?? <span aria-hidden="true">⋯</span>}
      </button>
      {open && (
        <div className={styles.list} role="menu" ref={list}
          style={pos ? { top: pos.top, left: pos.left } : { opacity: 0, pointerEvents: "none" }} aria-label={t("more.label", { name })} onKeyDown={onListKey}>
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem" tabIndex={-1}
              className={it.danger ? styles.danger : undefined} data-testid={it.testId}
              onClick={() => { close(true); it.onSelect(); }}>
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
