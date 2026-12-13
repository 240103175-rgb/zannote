"use client";

/**
 * Per-browser display preferences: seasonal decorations and colour theme.
 * Stored in localStorage (never sent to the server); every reader re-renders on change.
 */
import { useSyncExternalStore } from "react";
import { PREFS_KEY } from "./themeBoot";

export { PREFS_KEY };

export type Theme = "system" | "light" | "dark";
export type Prefs = { snow: boolean; garland: boolean; theme: Theme };

export const DEFAULT_PREFS: Prefs = { snow: true, garland: true, theme: "system" };
const EVENT = "zn-prefs";

export function parsePrefs(raw: string | null): Prefs {
  try {
    const p = JSON.parse(raw ?? "{}") as Partial<Prefs>;
    return {
      snow: typeof p.snow === "boolean" ? p.snow : DEFAULT_PREFS.snow,
      garland: typeof p.garland === "boolean" ? p.garland : DEFAULT_PREFS.garland,
      theme: p.theme === "light" || p.theme === "dark" ? p.theme : "system",
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

let cache: { raw: string | null; value: Prefs } | null = null;

function read(): Prefs {
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(PREFS_KEY); } catch { /* storage blocked */ }
  if (!cache || cache.raw !== raw) cache = { raw, value: parsePrefs(raw) };
  return cache.value;
}

export function setPrefs(patch: Partial<Prefs>): void {
  const next = { ...read(), ...patch };
  try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
  cache = null;
  applyTheme(next.theme);
  window.dispatchEvent(new Event(EVENT));
}

/** `data-theme` on <html> wins over the OS setting; "system" removes it. */
export function applyTheme(theme: Theme): void {
  const el = document.documentElement;
  if (theme === "system") delete el.dataset.theme;
  else el.dataset.theme = theme;
}

function subscribe(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => { if (e.key === PREFS_KEY) { cache = null; cb(); } };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage); // other tabs
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", onStorage); };
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_PREFS);
}
