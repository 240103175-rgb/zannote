/** Server-safe: shared by the root layout (inline script) and lib/prefs.ts. */
export const PREFS_KEY = "zn_prefs";

/** Runs inline in <head> before first paint, so a dark-theme user never sees a white flash. */
export const THEME_BOOT_SCRIPT = `try{var p=JSON.parse(localStorage.getItem("${PREFS_KEY}")||"{}");if(p.theme==="dark"||p.theme==="light")document.documentElement.dataset.theme=p.theme}catch(e){}`;
