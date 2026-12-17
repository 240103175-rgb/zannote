"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api } from "@/lib/api/client";
import { snippetParts } from "@/lib/law";
import styles from "./library.module.css";
import { useT } from "@/lib/i18n/client";
import { lawLabel } from "@/lib/lawNames";

type Hit = { slug: string; law_title: string; ord: number; path: string; snippet: string };

/** Search across the library; the query lives in the URL so «назад» returns to the results. */
export function LibrarySearch({ slug }: { slug?: string }) {
  return <Suspense fallback={null}><Search slug={slug} /></Suspense>;
}

function Search({ slug }: { slug?: string }) {
  const { t, lang } = useT();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const q = params.get("q") ?? "";
  const [draft, setDraft] = useState(q);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { setDraft(q); }, [q]);
  useEffect(() => {
    if (!q.trim()) { setHits(null); return; }
    let live = true;
    setErr(null);
    void api.GET("/v1/library/search", { params: { query: { q, ...(slug ? { slug } : {}) } } }).then(({ data, error }) => {
      if (!live) return;
      if (error) { setErr(t("search.failed")); setHits([]); } else setHits(data.items);
    });
    return () => { live = false; };
  }, [q, slug, t]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next = new URLSearchParams(params);
    if (draft.trim()) next.set("q", draft.trim()); else next.delete("q");
    router.replace(`${path}?${next}`, { scroll: false });
  }

  const back = `${path}?${new URLSearchParams({ q })}`;
  return (
    <section className={styles.lawHead} aria-label={t("search.label")}>
      <form className={styles.search} onSubmit={submit} role="search">
        <input type="search" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={200}
          placeholder={slug ? t("search.inLaw") : t("search.placeholder")}
          aria-label={t("search.aria")} data-testid="library-q" />
        <button className="btn" data-testid="library-search">{t("search.go")}</button>
      </form>
      {err && <p role="alert">{err}</p>}
      {hits !== null && !err && (
        hits.length === 0 ? (
          <p className={styles.empty} data-testid="library-no-hits">{t("search.none", { q })}</p>
        ) : (
          <ol className={styles.hits} data-testid="library-hits">
            {hits.map((h) => (
              <li key={`${h.slug}-${h.ord}`} className={styles.hit}>
                <Link href={`/library/${h.slug}?article=${h.ord}&from=${encodeURIComponent(back)}`} data-testid="library-hit">
                  <span className={styles.hitPath} data-content>{slug ? "" : `${lawLabel({ slug: h.slug, title: h.law_title }, lang).title} · `}{h.path}</span>
                  <span className={styles.hitText}>
                    {snippetParts(h.snippet).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )
      )}
    </section>
  );
}
