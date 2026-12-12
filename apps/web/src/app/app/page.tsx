"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { api, errorText, type Notebook, type Usage } from "@/lib/api/client";
import { useMe } from "@/lib/useMe";
import { ROLE_RU, plural } from "@/lib/text";
import styles from "./app.module.css";

export default function Notebooks() {
  const { me } = useMe();
  const [items, setItems] = useState<Notebook[] | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [title, setTitle] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function load() {
    const [nb, us] = await Promise.all([api.GET("/v1/notebooks"), api.GET("/v1/billing/usage")]);
    setItems(nb.data?.items ?? []);
    setUsage(us.data ?? null);
  }
  useEffect(() => { void load(); }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    const { data, error } = await api.POST("/v1/notebooks", { body: { title } });
    if (error) {
      setBusy(false);
      return setErr(errorText(error));
    }
    router.push(`/app/n/${data.id}`);
  }

  return (
    <>
      <SiteHeader right={<span className="muted">{me?.display_name}</span>} />
      <main className="wrap">
        <div className={styles.listHead}>
          <div>
            <h1>Блокноты</h1>
            {usage && (
              <p className={styles.usage}>
                Тариф {usage.plan}: вопросов {usage.questions_used} из {usage.questions_limit},
                блокнотов {usage.notebooks_used} из {usage.notebooks_limit}
              </p>
            )}
          </div>
        </div>
        <form className={styles.create} onSubmit={create}>
          <label htmlFor="nb-title" className="sr-only">Название блокнота</label>
          <input id="nb-title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder="Например: Трудовые споры" data-testid="nb-title" />
          <button className="btn" type="submit" data-testid="nb-create" disabled={busy}>
            {busy ? "Создаём…" : "Создать блокнот"}
          </button>
        </form>
        {err && <p className="error" role="alert">{err}</p>}
        {items && items.length === 0 && (
          <p className={styles.empty}>
            Блокнотов пока нет. Создайте первый и добавьте в него свой договор — законы РК уже внутри.
          </p>
        )}
        <ul className={styles.list}>
          {items?.map((n) => (
            <li key={n.id}>
              <Link href={`/app/n/${n.id}`}>
                <strong>{n.title}</strong>
                <span className="muted">{plural(n.source_count, "источник", "источника", "источников")}, {ROLE_RU[n.role]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
