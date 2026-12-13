/** Fire-and-forget toast: any component calls toast("…"), the <Toaster/> in the layout shows it. */
export const TOAST_EVENT = "zn-toast";

export function toast(message: string): void {
  window.dispatchEvent(new CustomEvent<string>(TOAST_EVENT, { detail: message }));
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

export async function copyText(text: string, done = "Скопировано"): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
    return;
  } catch {
    /* fall through to the legacy path */
  }
  toast(legacyCopy(text) ? done : "Не удалось скопировать — выделите текст вручную");
}
