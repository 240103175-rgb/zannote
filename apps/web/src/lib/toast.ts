import { pickLang, translate } from "./i18n/core";
/** Fire-and-forget toast: any component calls toast("…"), the <Toaster/> in the layout shows it. */
export const TOAST_EVENT = "zn-toast";

export type ToastAction = { label: string; run: () => void | Promise<void> };
export type ToastDetail = { message: string; action?: ToastAction };

/** A short message; with `action` it stays longer and carries one button (e.g. «Отменить»). */
export function toast(message: string, action?: ToastAction): void {
  window.dispatchEvent(new CustomEvent<ToastDetail>(TOAST_EVENT, { detail: { message, action } }));
}

/** Old-school copy for browsers/iframes where the async Clipboard API is not allowed. */
function legacyCopy(text: string): boolean {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  ta.remove();
  return ok;
}

/** Texts outside React: the page's language is on <html lang>. */
function pageT(key: "copy.done" | "copy.failed"): string {
  return translate(pickLang(typeof document === "undefined" ? undefined : document.documentElement.lang), key);
}

export async function copyText(text: string, done = pageT("copy.done")): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
    return;
  } catch {
    /* fall through to the legacy path */
  }
  toast(legacyCopy(text) ? done : pageT("copy.failed"));
}
