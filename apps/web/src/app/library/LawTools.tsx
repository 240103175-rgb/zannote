"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { api, errorText, type Notebook } from "@/lib/api/client";
import { citation } from "@/lib/law";
import { copyText, toast } from "@/lib/toast";
import { hasSessionHint } from "@/lib/useMe";
import styles from "./library.module.css";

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
export function ArticleTools({ ord, path, title, url }: { ord: number; path: string; title: string; url: string }) {
  const text = () => document.querySelector(`#c-${ord} [data-text]`)?.textContent ?? "";
  return (
    <span className={styles.articleTools}>
      <button type="button" data-testid="article-copy-link" aria-label={`Скопировать ссылку: ${path}`}
        onClick={() => void copyText(url, "Ссылка на статью скопирована")}>Ссылка</button>
      <button type="button" data-testid="article-copy-cite" aria-label={`Скопировать цитату: ${path}`}
        onClick={() => void copyText(citation(title, path, text(), url), "Цитата скопирована")}>Цитата</button>
    </span>
  );
}

/** Find in this law: shows only the articles that contain the words, with a count. */
export function FindInLaw() {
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
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти в этом законе"
        aria-label="Найти в этом законе" data-testid="law-find" />
      {found !== null && (
        <span className={styles.meta} role="status" data-testid="law-find-count">
          {found === 0 ? "Ничего не найдено" : `Найдено фрагментов: ${found}`}
        </span>
      )}
      {q && <button type="button" className="btn btn-quiet" onClick={() => setQ("")}>Сбросить</button>}
    </div>
  );
}

/** Put this law into one of the user's notebooks (or a new one) to ask questions about it. */
export function AddLawToNotebook({ slug, title }: { slug: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => { setSignedIn(hasSessionHint()); }, []);
  if (!signedIn) {
    return (
      <Link className="btn" href={`/login?next=${encodeURIComponent(`/library/${slug}`)}`} data-testid="law-add-login">
        Войти, чтобы задать вопрос по закону
      </Link>
    );
  }
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)} data-testid="law-add">Добавить в блокнот</button>
      {open && <PickNotebook slug={slug} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}

function PickNotebook({ slug, title, onClose }: { slug: string; title: string; onClose: () => void }) {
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
      <Dialog title="Закон в блокноте" onClose={onClose}>
        <p>«{title}» добавлен. Задавайте вопросы — ответы будут со ссылками на статьи.</p>
        <Link className="btn" href={`/app/n/${done}`} data-testid="law-open-notebook">Открыть блокнот</Link>
      </Dialog>
    );
  }
  return (
    <Dialog title="Добавить в блокнот" onClose={onClose}>
      {items === null ? <p>Загружаю блокноты…</p> : (
        <ul className={styles.notebooks}>
          {items.map((n) => (
            <li key={n.id}>
              <button type="button" className="btn btn-quiet" disabled={busy !== null} onClick={() => void add(n.id)} data-testid="law-pick">
                {busy === n.id ? "Добавляю…" : n.title}
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="btn" disabled={busy !== null} onClick={() => void createAndAdd()} data-testid="law-new-notebook">
              {busy === "new" ? "Создаю…" : "Новый блокнот с этим законом"}
            </button>
          </li>
        </ul>
      )}
    </Dialog>
  );
}
