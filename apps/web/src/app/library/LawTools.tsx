"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { api, errorText, type Notebook, type SavedArticle } from "@/lib/api/client";
import { citation } from "@/lib/law";
import { SAVED_PAGE } from "@/lib/saved";
import { copyText, toast } from "@/lib/toast";
import { hasSessionHint } from "@/lib/useMe";
import styles from "./library.module.css";
import { useT } from "@/lib/i18n/client";

/** Deep link `?article=<ord>`: scroll to the article and mark it. */
export function ScrollToArticle({ ord }: { ord?: string }) {
  useEffect(() => {
    if (!ord) return;
    const el = document.getElementById(`c-${ord}`);
    if (!el) return;
    el.dataset.target = "true";
    el.scrollIntoView({ block: "start" });
  }, [ord]);
  return null;
}

/** Copy a link to the article or a ready citation (its text plus the law and article). */
/** `label`: the path as shown (the parser's «Преамбула» translated, #384) for screen readers. */
export function ArticleTools({ ord, path, label = path, title, url }: { ord: number; path: string; label?: string; title: string; url: string }) {
  const { t } = useT();
  const text = () => document.querySelector(`#c-${ord} [data-text]`)?.textContent ?? "";
  return (
    <span className={styles.articleTools}>
      <button type="button" data-testid="article-copy-link" aria-label={t("law.copyLinkLabel", { path: label })}
        onClick={() => void copyText(url, t("law.linkCopied"))}>{t("law.link")}</button>
      <button type="button" data-testid="article-copy-cite" aria-label={t("law.copyCiteLabel", { path: label })}
        onClick={() => void copyText(citation(title, path, text(), url), t("law.citeCopied"))}>{t("law.cite")}</button>
      <SaveArticle ord={ord} path={path} label={label} />
    </span>
  );
}

/** Find in this law: shows only the articles that contain the words, with a count. */
export function FindInLaw() {
  const { t } = useT();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      let n = 0;
      document.querySelectorAll<HTMLElement>("[data-article]").forEach((el) => {
        const hay = (el.textContent ?? "").toLowerCase();
        const hit = words.every((w) => hay.includes(w));
        el.hidden = words.length > 0 && !hit;
        if (hit) n++;
      });
      setFound(words.length ? n : null);
    }, 150);
    return () => clearTimeout(timer.current);
  }, [q]);
  return (
    <div className={styles.find} role="search">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("law.find")}
        aria-label={t("law.find")} data-testid="law-find" />
      {found !== null && (
        <span className={styles.meta} role="status" data-testid="law-find-count">
          {found === 0 ? t("law.notFound") : t("law.found", { n: found })}
        </span>
      )}
      {q && <button type="button" className="btn btn-quiet" onClick={() => setQ("")}>{t("law.reset")}</button>}
    </div>
  );
}

/** Put this law into one of the user's notebooks (or a new one) to ask questions about it. */
export function AddLawToNotebook({ slug, title }: { slug: string; title: string }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => { setSignedIn(hasSessionHint()); }, []);
  if (!signedIn) {
    return (
      <Link className="btn" href={`/login?next=${encodeURIComponent(`/library/${slug}`)}`} data-testid="law-add-login">
        {t("law.loginToAsk")}
      </Link>
    );
  }
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)} data-testid="law-add">{t("law.addToNotebook")}</button>
      {open && <PickNotebook slug={slug} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}

function PickNotebook({ slug, title, onClose }: { slug: string; title: string; onClose: () => void }) {
  const { t } = useT();
  const [items, setItems] = useState<Notebook[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => { void api.GET("/v1/notebooks").then(({ data }) => setItems(data?.items ?? [])); }, []);

  async function add(notebookId: string) {
    setBusy(notebookId);
    const { error } = await api.POST("/v1/notebooks/{notebook_id}/sources/library", {
      params: { path: { notebook_id: notebookId } }, body: { slug },
    });
    setBusy(null);
    if (error && (error as { detail?: string }).detail !== "source_already_in_notebook") return toast(errorText(error));
    setDone(notebookId);
  }
  async function createAndAdd() {
    setBusy("new");
    const { data, error } = await api.POST("/v1/notebooks", { body: { title } });
    if (error || !data) { setBusy(null); return toast(errorText(error)); }
    await add(data.id);
  }

  if (done) {
    return (
      <Dialog title={t("law.inNotebook")} onClose={onClose}>
        <p>{t("law.added", { title })}</p>
        <Link className="btn" href={`/app/n/${done}`} data-testid="law-open-notebook">{t("law.openNotebook")}</Link>
      </Dialog>
    );
  }
  return (
    <Dialog title={t("law.addToNotebook")} onClose={onClose}>
      {items === null ? <p>{t("law.loadingNotebooks")}</p> : (
        <ul className={styles.notebooks}>
          {items.map((n) => (
            <li key={n.id}>
              <button type="button" className="btn btn-quiet" disabled={busy !== null} onClick={() => void add(n.id)} data-testid="law-pick">
                {busy === n.id ? t("law.adding") : n.title}
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="btn" disabled={busy !== null} onClick={() => void createAndAdd()} data-testid="law-new-notebook">
              {busy === "new" ? t("law.creating") : t("law.newNotebook")}
            </button>
          </li>
        </ul>
      )}
    </Dialog>
  );
}

type SavedState = {
  slug: string;
  signedIn: boolean | null;
  byPath: Map<string, SavedArticle>;
  toggle: (ord: number, path: string) => Promise<void>;
};
const SavedCtx = createContext<SavedState | null>(null);

/** Which articles of this law the reader has saved (#294); one request per page. */
export function SavedProvider({ slug, children }: { slug: string; children: React.ReactNode }) {
  const { t } = useT();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [byPath, setByPath] = useState<Map<string, SavedArticle>>(new Map());
  useEffect(() => {
    if (!hasSessionHint()) return setSignedIn(false);
    void api.GET("/v1/saved-articles", { params: { query: { slug } } }).then(({ data, response }) => {
      setSignedIn(response.status !== 401);
      setByPath(new Map((data?.items ?? []).map((i) => [i.path, i])));
    });
  }, [slug]);
  const toggle = useCallback(async (ord: number, path: string) => {
    const had = byPath.get(path);
    if (had) {
      const { error } = await api.DELETE("/v1/saved-articles/{saved_id}", { params: { path: { saved_id: had.id } } });
      if (error) return toast(errorText(error));
      setByPath((m) => { const n = new Map(m); n.delete(path); return n; });
      return toast(t("law.unsaved"));
    }
    const { data, error } = await api.POST("/v1/saved-articles", { body: { slug, ord } });
    if (error || !data) return toast(errorText(error));
    setByPath((m) => new Map(m).set(data.path, data));
    toast(t("law.savedToast"));
  }, [byPath, slug, t]);
  return <SavedCtx.Provider value={{ slug, signedIn, byPath, toggle }}>{children}</SavedCtx.Provider>;
}

function SaveArticle({ ord, path, label }: { ord: number; path: string; label: string }) {
  const { t } = useT();
  const ctx = useContext(SavedCtx);
  const [busy, setBusy] = useState(false);
  if (!ctx || ctx.signedIn === null) return null;
  if (!ctx.signedIn) {
    const next = `/library/${ctx.slug}?article=${ord}`;
    return <Link href={`/login?next=${encodeURIComponent(next)}`} data-testid="article-save-login">{t("law.save")}</Link>;
  }
  const saved = ctx.byPath.has(path);
  return (
    <button type="button" data-testid="article-save" data-saved={saved} aria-pressed={saved} disabled={busy}
      aria-label={`${saved ? t("law.unsave") : t("law.save")}: ${label}`}
      onClick={() => { setBusy(true); void ctx.toggle(ord, path).finally(() => setBusy(false)); }}>
      {saved ? t("law.savedStar") : t("law.saveStar")}
    </button>
  );
}

/** «Сохранённые статьи» for a signed-in reader. */
export function SavedLink() {
  const { t } = useT();
  const [show, setShow] = useState(false);
  useEffect(() => setShow(hasSessionHint()), []);
  return show ? <Link href={SAVED_PAGE} className="btn btn-quiet" data-testid="saved-link">{t("law.savedLink")}</Link> : null;
}
