"use client";

import { useEffect, useState } from "react";
import { api, errorText, type Source } from "@/lib/api/client";
import { Spinner } from "./Skeleton";
import { lawUri } from "@/lib/law";
import styles from "./LawLibrary.module.css";

type Law = { slug: string; title: string; summary: string; url: string; ready: boolean; chunk_count: number };

/**
 * Built-in codes: already split into articles and indexed on our side, so adding one is instant
 * and does not depend on adilet.zan.kz being up.
 */
export function LawLibrary({ notebookId, sources, onAdded, onNoneReady }: {
  notebookId: string; sources: Source[]; onAdded: () => Promise<unknown>; onNoneReady?: () => void;
}) {
  const [laws, setLaws] = useState<Law[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void api.GET("/v1/library").then(({ data, error }) => {
      if (!live) return;
      if (error || !data) setLoadErr(errorText(error));
      else {
        setLaws(data.items);
        if (!data.items.some((l) => l.ready)) onNoneReady?.();
      }
    });
    return () => { live = false; };
  }, [onNoneReady]);

  async function add(slug: string) {
    setBusy(slug);
    setErr(null);
    const { error } = await api.POST("/v1/notebooks/{notebook_id}/sources/library", {
      params: { path: { notebook_id: notebookId } }, body: { slug },
    });
    if (error) setErr(errorText(error));
    else await onAdded();
    setBusy(null);
  }

  if (loadErr) return <p className="error" role="alert">{loadErr}</p>;
  if (!laws) {
    return <p className={styles.loading} aria-busy="true"><Spinner /> Загружаем библиотеку законов…</p>;
  }
  const have = new Set(sources.map((s) => s.uri));
  if (!laws.some((l) => l.ready)) {
    return (
      <p className={styles.lead} data-testid="library-preparing">
        Библиотека законов ещё готовится. Пока вставьте текст закона во вкладке «Текст» или
        загрузите PDF/DOCX — ответы будут со ссылками на статьи так же.
      </p>
    );
  }
  return (
    <div className={styles.wrap}>
      <p className={styles.lead}>
        Официальные тексты с adilet.zan.kz, уже разбитые на статьи. Добавляются мгновенно.
      </p>
      <ul className={styles.list} data-testid="library">
        {laws.map((l) => {
          const added = have.has(lawUri(l));
          return (
            <li key={l.slug} data-testid="library-law" data-slug={l.slug}>
              <div className={styles.text}>
                <span className={styles.title}>{l.title}</span>
                <span className={styles.summary}>{l.summary}</span>
              </div>
              {added ? (
                <span className={styles.added} data-testid="library-added">✓ Добавлен</span>
              ) : l.ready ? (
                <button type="button" className="btn btn-quiet" disabled={busy !== null} aria-busy={busy === l.slug}
                  onClick={() => void add(l.slug)} data-testid="library-add">
                  {busy === l.slug ? <><Spinner /> Добавляем…</> : "Добавить"}
                </button>
              ) : (
                <span className={styles.pending} title="Мы ещё индексируем этот закон">Готовится…</span>
              )}
            </li>
          );
        })}
      </ul>
      {err && <p className="error" role="alert">{err}</p>}
    </div>
  );
}
