"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api/client";
import {
  actions, grouped, hitItems, type Item, lawItems, matchParts, pushRecent, RECENT_KEY, recentItems,
} from "@/lib/palette";
import { Spinner } from "./Skeleton";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import styles from "./CommandPalette.module.css";

/** Any component opens the palette with openPalette(); Ctrl+K / ⌘K does it from anywhere. */
export const OPEN_EVENT = "zn-open-search";
export function openPalette(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

type Who = { signedIn: boolean; isAdmin: boolean };

function readRecent(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Who is looking: asked once per page, so guests get laws and public actions only. */
function useWho(open: boolean): Who | null {
  const [who, setWho] = useState<Who | null>(null);
  useEffect(() => {
    if (!open || who) return;
    void api.GET("/v1/me").then(({ data }) => setWho({ signedIn: Boolean(data), isAdmin: Boolean(data?.is_admin) }))
      .catch(() => setWho({ signedIn: false, isAdmin: false }));
  }, [open, who]);
  return who;
}

/** Results for a query: the user's own data and laws, fetched together, stale answers dropped. */
function useResults(q: string, who: Who | null): { items: Item[]; loading: boolean; failed: boolean } {
  const { t: tr } = useT();
  const [state, setState] = useState({ items: [] as Item[], loading: false, failed: false });
  const seq = useRef(0);
  useEffect(() => {
    const query = q.trim();
    if (query.length < 2 || !who) { setState({ items: [], loading: false, failed: false }); return; }
    const mine = ++seq.current;
    setState((s) => ({ ...s, loading: true }));
    const t = setTimeout(async () => {
      const [own, laws] = await Promise.all([
        who.signedIn ? api.GET("/v1/search", { params: { query: { q: query } } }).catch(() => ({ data: undefined, error: true })) : Promise.resolve({ data: { items: [] }, error: undefined }),
        api.GET("/v1/library/search", { params: { query: { q: query } } }).catch(() => ({ data: undefined, error: true })),
      ]);
      if (mine !== seq.current) return;
      setState({
        items: [...hitItems(own.data?.items ?? [], (title) => tr("pal.inNotebook", { title })), ...lawItems(laws.data?.items ?? [])],
        loading: false,
        failed: Boolean(own.error && laws.error),
      });
    }, 180);
    return () => clearTimeout(t);
  }, [q, who, tr]);
  return state;
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const show = () => { opener.current = document.activeElement as HTMLElement | null; setOpen(true); };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); show(); }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, show);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(OPEN_EVENT, show); };
  }, []);

  const close = useCallback(() => { setOpen(false); opener.current?.focus?.(); }, []);
  if (!open) return null;
  return <Palette onClose={close} />;
}

function Palette({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [recent, setRecent] = useState<string[]>(readRecent);
  const [active, setActive] = useState(0);
  const who = useWho(true);
  const { items: found, loading, failed } = useResults(q, who);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);

  const items = useMemo(() => {
    const acts = (who ? actions(q, who) : []).map((a) => ({
      ...a, title: t(`pal.${a.id}` as Key), hint: a.hint ? t(`pal.${a.id}.hint` as Key) : undefined,
    }));
    const list = q.trim().length < 2 ? [...recentItems(recent), ...acts] : [...acts, ...found];
    return grouped(list).flatMap((g) => g.items);
  }, [q, who, recent, found, t]);
  useEffect(() => { setActive(0); }, [q, found.length]);

  const choose = useCallback((item: Item | undefined) => {
    if (!item) return;
    if (item.fill) { setQ(item.fill); input.current?.focus(); return; }
    const next = pushRecent(recent, q);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* private mode: not kept */ }
    onClose();
    if (!item.href) return;
    // the same page with other parameters (another answer, a review) reads them on load: reload it
    if (new URL(item.href, window.location.href).pathname === window.location.pathname) window.location.assign(item.href);
    else router.push(item.href);
  }, [recent, q, onClose, router]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(items.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(items[active]); }
  };

  const clearRecent = () => { setRecent([]); try { localStorage.removeItem(RECENT_KEY); } catch { /* nothing kept */ } };
  return (
    <div className={styles.backdrop} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={styles.panel} role="dialog" aria-modal="true" aria-label={t("nav.searchLabel")} data-testid="palette">
        <div className={styles.field}>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m13 13 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
            placeholder={who?.signedIn ? t("pal.placeholderUser") : t("pal.placeholderGuest")}
            role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"
            aria-activedescendant={items[active] ? `pi-${items[active]!.id}` : undefined} data-testid="palette-input" />
          {loading && <Spinner />}
          {/* a phone has no Esc key: the button closes it there, and shows the key on a desktop */}
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label={t("pal.close")} data-testid="palette-close">
            <span className={styles.kbd}>Esc</span>
          </button>
        </div>
        <Results items={items} active={active} q={q} onHover={setActive} onPick={choose} />
        <Footer q={q} loading={loading} failed={failed} empty={items.length === 0} hasRecent={recent.length > 0} onClear={clearRecent} />
      </div>
    </div>
  );
}

function Results({ items, active, q, onHover, onPick }: {
  items: Item[]; active: number; q: string; onHover: (i: number) => void; onPick: (i: Item) => void;
}) {
  const { t } = useT();
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [active]);
  let n = -1;
  return (
    <ul className={styles.list} id="palette-list" role="listbox" aria-label={t("pal.results")} ref={list}>
      {grouped(items).map((g) => (
        <li key={g.group} role="presentation">
          <p className={styles.group} aria-hidden="true">{t(`pal.g.${g.group}`)}</p>
          <ul role="group" aria-label={t(`pal.g.${g.group}`)} className={styles.groupList}>
            {g.items.map((item) => {
              const i = ++n;
              return (
                <li key={item.id} id={`pi-${item.id}`} role="option" aria-selected={i === active} className={styles.item}
                  onMouseMove={() => onHover(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(item)}
                  data-testid="palette-item" data-group={item.group}>
                  <span className={styles.title}>{matchParts(item.title, q).map((p, k) => p.hit ? <mark key={k}>{p.text}</mark> : <span key={k}>{p.text}</span>)}</span>
                  {item.hint && <span className={styles.hint}>{item.hint}</span>}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function Footer({ q, loading, failed, empty, hasRecent, onClear }: {
  q: string; loading: boolean; failed: boolean; empty: boolean; hasRecent: boolean; onClear: () => void;
}) {
  const { t } = useT();
  const searching = q.trim().length >= 2;
  return (
    <div className={styles.footer}>
      {failed && <span role="alert">{t("pal.failed")}</span>}
      {!failed && searching && !loading && empty && <span data-testid="palette-empty">{t("pal.empty")}</span>}
      {!searching && <span>{t("pal.hint")}</span>}
      {!searching && hasRecent && (
        <button type="button" className={styles.clear} onClick={onClear} data-testid="palette-clear-recent">{t("pal.clearRecent")}</button>
      )}
    </div>
  );
}

/** The header button: shows the shortcut, opens the palette. */
export function SearchButton() {
  const { t } = useT();
  const [mac, setMac] = useState(false);
  useEffect(() => { setMac(/Mac|iPhone|iPad/.test(navigator.platform)); }, []);
  return (
    <button type="button" className={styles.trigger} onClick={openPalette} data-testid="nav-search" aria-keyshortcuts="Control+K Meta+K" aria-label={t("nav.searchLabel")}>
      <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m13 13 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      <span className="hide-xs">{t("nav.search")}</span>
      <kbd className={`${styles.kbd} hide-xs`}>{mac ? "⌘K" : "Ctrl K"}</kbd>
    </button>
  );
}
