/**
 * #317: a notebook deleted from inside it is restorable from the list page it lands on.
 * The deleting page leaves a note in sessionStorage; the list page picks it up once and offers «Отменить».
 */
const KEY = "zn_undo_delete";

export type Deleted = { id: string; title: string };

export function handOffUndo(nb: Deleted): void {
  try { sessionStorage.setItem(KEY, JSON.stringify(nb)); } catch { /* private mode: no undo, the trash still has it */ }
}

export function takeUndo(): Deleted | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (v && typeof v === "object" && "id" in v && "title" in v && typeof v.id === "string" && typeof v.title === "string") {
      return { id: v.id, title: v.title };
    }
  } catch { /* ignore */ }
  return null;
}
