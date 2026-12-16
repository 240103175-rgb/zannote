"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ErrorLine } from "@/components/ErrorLine";
import { Loading, Skeleton } from "@/components/Skeleton";
import { api, errorText, formatDate, type SavedArticle } from "@/lib/api/client";
import { articleLabel, groupByLaw, savedHref } from "@/lib/saved";
import { toast } from "@/lib/toast";
import { hasSessionHint, useMe } from "@/lib/useMe";
import ui from "@/components/ui.module.css";
import styles from "./saved.module.css";

export function SavedList() {
  useMe(); // a guest is sent to log in and comes back here
  const [items, setItems] = useState<SavedArticle[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // removed rows stay in place with «Вернуть» until the page is left
  const [removed, setRemoved] = useState<Map<string, SavedArticle>>(new Map());

  const load = useCallback(async () => {
    if (!hasSessionHint()) return; // useMe is already sending the guest to log in
    const { data, error } = await api.GET("/v1/saved-articles");
    if (error || !data) return setErr(errorText(error));
    setErr(null);
    setItems(data.items);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function remove(s: SavedArticle) {
    const { error } = await api.DELETE("/v1/saved-articles/{saved_id}", { params: { path: { saved_id: s.id } } });
    if (error) return toast(errorText(error));
    setRemoved((m) => new Map(m).set(s.id, s));
  }
  async function restore(s: SavedArticle) {
    const { data, error } = await api.POST("/v1/saved-articles", { body: { slug: s.law_slug, ord: s.ord, note: s.note } });
    if (error || !data) return toast(errorText(error));
    setRemoved((m) => { const n = new Map(m); n.delete(s.id); return n; });
    setItems((xs) => (xs ?? []).map((x) => (x.id === s.id ? data : x)));
  }
  const replace = (s: SavedArticle) => setItems((xs) => (xs ?? []).map((x) => (x.id === s.id ? s : x)));

  if (err) {
    return (
      <div className={styles.empty}>
        <ErrorLine text={err} />
        <button type="button" className="btn btn-quiet" onClick={() => void load()}>Повторить</button>
      </div>
    );
  }
  if (items === null) {
    return (
      <Loading label="Загружаем сохранённые статьи…">
        <div className={styles.list} aria-hidden="true">
          {[70, 55, 62].map((w) => <Skeleton key={w} w={`${w}%`} h={18} />)}
        </div>
      </Loading>
    );
  }
  if (items.length === 0) {
    return (
      <div className={styles.empty} data-testid="saved-empty">
        <p><strong>Пока ничего не сохранено.</strong></p>
        <p>Откройте закон в библиотеке и нажмите «☆ Сохранить» рядом со статьёй — она появится здесь.</p>
        <Link href="/library" className="btn">Открыть библиотеку</Link>
      </div>
    );
  }
  return (
    <div className={styles.list}>
      {groupByLaw(items).map((g) => (
        <section key={g.slug} aria-labelledby={`law-${g.slug}`} className={styles.law}>
          <h2 id={`law-${g.slug}`}><Link href={`/library/${g.slug}`}>{g.title}</Link> <span>{g.items.length}</span></h2>
          <ul>
            {g.items.map((s) => removed.has(s.id) ? (
              <li key={s.id} className={styles.removed} data-testid="saved-removed">
                «{articleLabel(s.path)}» убрана из сохранённых.
                <button type="button" className={ui.linkBtn} onClick={() => void restore(s)} data-testid="saved-undo">Вернуть</button>
              </li>
            ) : (
              <SavedItem key={s.id} s={s} onRemove={() => void remove(s)} onChange={replace} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function SavedItem({ s, onRemove, onChange }: { s: SavedArticle; onRemove: () => void; onChange: (s: SavedArticle) => void }) {
  const [editing, setEditing] = useState(false);
  return (
    <li className={styles.item} data-testid="saved-item">
      <Link href={savedHref(s)} className={styles.title} data-testid="saved-open">{articleLabel(s.path)}</Link>
      <p className={styles.excerpt}>{s.excerpt}</p>
      {editing ? (
        <NoteEditor s={s} onDone={(next) => { if (next) onChange(next); setEditing(false); }} />
      ) : s.note ? (
        <p className={styles.note} data-testid="saved-note">{s.note}</p>
      ) : null}
      <div className={styles.actions}>
        <span>сохранено {formatDate(s.created_at)}</span>
        {!editing && (
          <button type="button" className={ui.linkBtn} onClick={() => setEditing(true)} data-testid="saved-note-edit">
            {s.note ? "Изменить заметку" : "Добавить заметку"}
          </button>
        )}
        <button type="button" className={ui.linkBtn} onClick={onRemove} data-testid="saved-remove">Убрать</button>
      </div>
    </li>
  );
}

function NoteEditor({ s, onDone }: { s: SavedArticle; onDone: (s: SavedArticle | null) => void }) {
  const [text, setText] = useState(s.note ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await api.PATCH("/v1/saved-articles/{saved_id}", { params: { path: { saved_id: s.id } }, body: { note: text } });
    setBusy(false);
    if (error || !data) return setErr(errorText(error)); // the typed text stays in the box
    toast("Заметка сохранена");
    onDone(data);
  }
  return (
    <form onSubmit={save} className={styles.noteForm}>
      <label htmlFor={`note-${s.id}`} className="sr-only">Заметка к статье</label>
      <textarea id={`note-${s.id}`} value={text} maxLength={2000} rows={3} autoFocus onChange={(e) => setText(e.target.value)}
        placeholder="Например: для спора с работодателем, п. 2" data-testid="saved-note-input" />
      <ErrorLine text={err} />
      <div className={styles.actions}>
        <button type="submit" className="btn btn-quiet" disabled={busy} aria-busy={busy} data-testid="saved-note-save">
          {busy ? "Сохраняем…" : "Сохранить заметку"}
        </button>
        <button type="button" className={ui.linkBtn} onClick={() => onDone(null)}>Отмена</button>
      </div>
    </form>
  );
}
