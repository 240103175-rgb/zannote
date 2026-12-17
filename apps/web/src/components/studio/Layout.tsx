"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/lib/i18n/client";
import styles from "./Studio.module.css";

type Sizes = { lw: number; rw: number; lc: boolean; rc: boolean };
const KEY = "zn.studio.layout"; // a display preference only; no contract data is kept here
const DEFAULT: Sizes = { lw: 280, rw: 380, lc: false, rc: false };
const LIMITS = { lw: [200, 420], rw: [300, 560] } as const;

function clamp(side: "lw" | "rw", v: number): number {
  const [lo, hi] = LIMITS[side];
  return Math.min(hi, Math.max(lo, Math.round(v)));
}

/** Panel widths and collapsed state (kept between visits), and the tablet drawer. */
export function useLayout() {
  const [sizes, setSizes] = useState<Sizes>(DEFAULT);
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Sizes> | null;
      if (saved) setSizes((s) => ({ ...s, ...saved }));
    } catch { /* a broken preference is ignored */ }
  }, []);
  const set = useCallback((patch: Partial<Sizes>) => {
    setSizes((s) => {
      const next = { ...s, ...patch };
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
      return next;
    });
  }, []);
  const openDrawer = useCallback(() => setDrawer(true), []);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  return useMemo(() => ({ sizes, set, drawer, openDrawer, closeDrawer }), [sizes, set, drawer, openDrawer, closeDrawer]);
}
export type LayoutState = ReturnType<typeof useLayout>;

/** A drag handle (and arrow keys) between two columns. */
function Handle({ side, layout }: { side: "lw" | "rw"; layout: LayoutState }) {
  const { t } = useT();
  const value = layout.sizes[side];
  const dir = side === "lw" ? 1 : -1;
  const start = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX;
    const move = (ev: PointerEvent) => layout.set({ [side]: clamp(side, value + dir * (ev.clientX - x0)) });
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const key = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 20 : e.key === "ArrowLeft" ? -20 : 0;
    if (!step) return;
    e.preventDefault();
    layout.set({ [side]: clamp(side, value + dir * step) });
  };
  const [lo, hi] = LIMITS[side];
  return (
    <div className={styles.handle} role="separator" aria-orientation="vertical" tabIndex={0} aria-label={t("st.resize")}
      aria-valuenow={value} aria-valuemin={lo} aria-valuemax={hi} onPointerDown={start} onKeyDown={key}
      data-testid={`studio-handle-${side}`} />
  );
}

function Rail({ label, onOpen, testid }: { label: string; onOpen: () => void; testid: string }) {
  return (
    <div className={styles.rail}>
      <button type="button" className={styles.iconBtn} onClick={onOpen} aria-label={label} title={label} data-testid={testid}>»</button>
    </div>
  );
}

/**
 * Desktop: three resizable, collapsible columns. Tablet: list + document, the analysis slides
 * over as a drawer. Phone: one pane at a time (tabs above).
 */
export function Layout({ layout, pane, left, center, right }: {
  layout: LayoutState; pane: string; left: React.ReactNode; center: React.ReactNode; right: React.ReactNode;
}) {
  const { t } = useT();
  const { lw, rw, lc, rc } = layout.sizes;
  const vars = { "--lw": lc ? "40px" : `${lw}px`, "--rw": rc ? "40px" : `${rw}px` } as React.CSSProperties;
  const close = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest("[data-drawer-close]")) layout.closeDrawer(); };
  return (
    <div className={styles.columns} data-pane={pane} style={vars} data-drawer={layout.drawer ? "open" : undefined}>
      <div className={styles.col} data-col="left">
        {lc ? <Rail label={t("st.expand")} onOpen={() => layout.set({ lc: false })} testid="studio-expand-left" /> : (
          <>
            <button type="button" className={styles.collapse} onClick={() => layout.set({ lc: true })} aria-label={t("st.collapse")}
              title={t("st.collapse")} data-testid="studio-collapse-left">«</button>
            {left}
          </>
        )}
      </div>
      {!lc && <Handle side="lw" layout={layout} />}
      <div className={styles.col} data-col="center">{center}</div>
      {!rc && <Handle side="rw" layout={layout} />}
      <div className={styles.col} data-col="right" onClick={close}>
        {rc ? <Rail label={t("st.expand")} onOpen={() => layout.set({ rc: false })} testid="studio-expand-right" /> : (
          <>
            <button type="button" className={`${styles.collapse} ${styles.collapseRight}`} onClick={() => layout.set({ rc: true })}
              aria-label={t("st.collapse")} title={t("st.collapse")} data-testid="studio-collapse-right">»</button>
            {right}
          </>
        )}
      </div>
      {layout.drawer && <div className={styles.scrim} onClick={layout.closeDrawer} aria-hidden />}
    </div>
  );
}
