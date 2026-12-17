"use client";

import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import { toast } from "@/lib/toast";
import type { Ctx } from "./Studio";
import styles from "./Studio.module.css";

type Sel = { quote: string; start: number; end: number; x: number; y: number };

/** Where the selection sits in the document text: the <pre> holds the text verbatim. */
function selectionIn(box: HTMLElement): Sel | null {
  const s = window.getSelection();
  if (!s || s.isCollapsed || s.rangeCount === 0) return null;
  const range = s.getRangeAt(0);
  const pre = box.querySelector<HTMLElement>("[data-doc-text]");
  if (!pre || !pre.contains(range.startContainer) || !pre.contains(range.endContainer)) return null;
  const quote = range.toString();
  if (quote.trim().length < 3) return null;
  const before = document.createRange();
  before.setStart(pre, 0);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  const rect = range.getBoundingClientRect();
  return { quote: quote.slice(0, 2000), start, end: start + quote.length, x: rect.left + rect.width / 2, y: rect.top };
}

/** Select text in the contract → a small button → a comment anchored to exactly that text. */
export function SelectionComment({ ctx, box }: { ctx: Ctx; box: React.RefObject<HTMLDivElement | null> }) {
  const { t } = useT();
  const [sel, setSel] = useState<Sel | null>(null);
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const up = () => setTimeout(() => { if (!open) setSel(selectionIn(el)); }, 0);
    el.addEventListener("mouseup", up);
    el.addEventListener("keyup", up);
    return () => { el.removeEventListener("mouseup", up); el.removeEventListener("keyup", up); };
  }, [box, open]);
  if (!sel) return null;
  async function save() {
    if (!sel) return;
    setBusy(true);
    const { error } = await api.POST("/v1/notebooks/{notebook_id}/reviews/{review_id}/comments", {
      params: { path: ctx.path }, body: { body, quote: sel.quote, char_start: sel.start, char_end: sel.end },
    });
    setBusy(false);
    if (error) return toast(errorText(error));
    toast(t("st.commentAdded"));
    setOpen(false); setSel(null); setBody("");
    ctx.bump();
  }
  const style = { left: Math.max(8, sel.x - 90), top: Math.max(64, sel.y - 44) };
  if (!open) {
    return (
      <button type="button" className={`btn ${styles.selBtn}`} style={style} onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(true)} data-testid="sel-comment">{t("st.commentSel")}</button>
    );
  }
  return (
    <div className={styles.selForm} style={{ ...style, top: Math.max(64, sel.y - 150) }} role="dialog" aria-label={t("st.commentSel")}>
      <p className={styles.small} data-content>«{sel.quote.slice(0, 120)}»</p>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={4000} autoFocus
        placeholder={t("st.commentSelPh")} aria-label={t("st.commentSelPh")} data-testid="sel-comment-text" />
      <div className={styles.dialogBtns}>
        <button type="button" className="btn btn-quiet" onClick={() => { setOpen(false); setSel(null); }}>{t("st.cancel")}</button>
        <button type="button" className="btn" disabled={busy || !body.trim()} onClick={() => void save()} data-testid="sel-comment-save">{t("st.save")}</button>
      </div>
    </div>
  );
}
