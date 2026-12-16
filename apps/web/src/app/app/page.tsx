"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { ActivityCard, AttentionCard, SavedCard } from "@/components/HomeOverview";
import home from "@/components/HomeOverview.module.css";
import { ErrorLine } from "@/components/ErrorLine";
import { Loading, Skeleton } from "@/components/Skeleton";
import { SiteHeader } from "@/components/SiteHeader";
import { MetersSkeleton, UsageMeters } from "@/components/UsageMeters";
import { UserMenu } from "@/components/UserMenu";
import ui from "@/components/ui.module.css";
import { PLAN_RU, api, errorText, formatDate, type Dashboard, type Notebook, type Usage } from "@/lib/api/client";
import { summary } from "@/lib/dashboard";
import { hasSessionHint, useMe } from "@/lib/useMe";
import { ROLE_RU, plural } from "@/lib/text";
import styles from "./app.module.css";

export default function Notebooks() {
  const { me } = useMe();
  const [items, setItems] = useState<Notebook[] | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [title, setTitle] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState<Notebook | null>(null);
  const [removing, setRemoving] = useState<Notebook | null>(null);

  const load = useCallback(async () => {
    if (!hasSessionHint()) return; // useMe is already sending the guest to /login
    const [nb, us, d] = await Promise.all([
      api.GET("/v1/notebooks"), api.GET("/v1/billing/usage"), api.GET("/v1/dashboard"),
    ]);
    setItems(nb.data?.items ?? []);
    setUsage(us.data ?? null);
    // the overview is a bonus: if it fails, the notebooks still work
    setDash(d.data ?? EMPTY_DASH);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    const { data, error } = await api.POST("/v1/notebooks", { body: { title } });
    if (error || !data) {
      setBusy(false);
      return setErr(errorText(error));
    }
    window.location.assign(`/app/n/${data.id}`);
  }


  return (
    <>
      <SiteHeader right={<UserMenu me={me} />} />
      <main id="main" className="wrap">
        <div className={styles.listHead}>
          <div>
            <h1>Главная</h1>
            <p className={styles.usage}>
              {greeting(me?.display_name)}В блокноте лежат законы и договоры — по ним ZanNote отвечает и проверяет.
            </p>
            {dash && dash.notebooks > 0 && <p className={home.summary} data-testid="home-summary">{summary(dash)}</p>}
          </div>
        </div>

        <div className={styles.layout}>
          <div>
            <AttentionCard d={dash} />
            <h2 className={styles.sectionHead}>Блокноты</h2>
            <form className={styles.create} onSubmit={create}>
              <label htmlFor="nb-title" className="sr-only">Название блокнота</label>
              <input id="nb-title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)}
                placeholder="Например: Трудовые споры" data-testid="nb-title" />
              <button className="btn" type="submit" data-testid="nb-create" disabled={busy} aria-busy={busy}>
                {busy ? "Создаём…" : "Создать блокнот"}
              </button>
            </form>
            <ErrorLine text={err} />

            <NotebookList items={items} onRename={setRenaming} onRemove={setRemoving} />
          </div>

          <div className={home.aside}>
            <PlanAside usage={usage} />
            <ActivityCard d={dash} />
            <SavedCard d={dash} />
          </div>
        </div>
      </main>

      {renaming && <RenameDialog nb={renaming} onClose={() => setRenaming(null)} onDone={load} />}
      {removing && <RemoveDialog nb={removing} meId={me?.id ?? ""} onClose={() => setRemoving(null)} onDone={load} />}
    </>
  );
}

function RenameDialog({ nb, onClose, onDone }: { nb: Notebook; onClose: () => void; onDone: () => Promise<void> }) {
  const [title, setTitle] = useState(nb.title);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await api.PATCH("/v1/notebooks/{notebook_id}", { params: { path: { notebook_id: nb.id } }, body: { title } });
    if (error) {
      setBusy(false);
      return setErr(errorText(error));
    }
    await onDone();
    onClose();
  }
  return (
    <Dialog title="Переименовать блокнот" onClose={onClose}>
      <form onSubmit={save} style={{ display: "grid", gap: 12 }}>
        <input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Название" data-testid="rename-input" />
        {err && <p className="error" role="alert">{err}</p>}
        <div className={ui.row}>
          <button className="btn" type="submit" disabled={busy} aria-busy={busy} data-testid="rename-save">
            {busy ? "Сохраняем…" : "Сохранить"}
          </button>
          <button className="btn btn-quiet" type="button" onClick={onClose}>Отмена</button>
        </div>
      </form>
    </Dialog>
  );
}

function RemoveDialog({ nb, meId, onClose, onDone }: { nb: Notebook; meId: string; onClose: () => void; onDone: () => Promise<void> }) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const owner = nb.role === "owner";
  async function go() {
    setBusy(true);
    const { error } = owner
      ? await api.DELETE("/v1/notebooks/{notebook_id}", { params: { path: { notebook_id: nb.id } } })
      : await api.DELETE("/v1/notebooks/{notebook_id}/members/{user_id}", { params: { path: { notebook_id: nb.id, user_id: meId } } });
    setBusy(false);
    if (error) return setErr(errorText(error));
    await onDone();
    onClose();
  }
  return (
    <Dialog title={owner ? "Удалить блокнот?" : "Покинуть блокнот?"} onClose={onClose}>
      <p>
        {owner
          ? <>Блокнот «{nb.title}» со всеми документами, ответами и проверками будет удалён для всех участников.</>
          : <>Вы потеряете доступ к «{nb.title}». Вернуться можно только по новому приглашению владельца.</>}
      </p>
      {err && <p className="error" role="alert">{err}</p>}
      <div className={ui.row}>
        <button className={`btn ${ui.btnDanger}`} type="button" onClick={() => void go()} disabled={busy} aria-busy={busy} data-testid="remove-confirm">
          {busy ? (owner ? "Удаляем…" : "Выходим…") : owner ? "Удалить" : "Покинуть"}
        </button>
        <button className="btn btn-quiet" type="button" onClick={onClose}>Отмена</button>
      </div>
    </Dialog>
  );
}

const EMPTY_DASH: Dashboard = {
  notebooks: 0, sources: 0, questions: 0, reviews: 0, open_conflicts: 0, open_not_covered: 0, attention: [], activity: [], saved_articles: 0, saved: [],
};

function greeting(name: string | undefined): string {
  return name ? `Здравствуйте, ${name}. ` : "";
}

function NotebookList({ items, onRename, onRemove }: {
  items: Notebook[] | null; onRename: (n: Notebook) => void; onRemove: (n: Notebook) => void;
}) {
  const [filter, setFilter] = useState("");
  const shown = useMemo(
    () => (items ?? []).filter((n) => n.title.toLowerCase().includes(filter.trim().toLowerCase())),
    [items, filter],
  );
  if (items === null) {
    return (
      <Loading label="Загружаем блокноты…">
        <ul className={styles.list} aria-hidden="true">
          {[62, 48, 55].map((w) => (
            <li key={w} className={styles.item} style={{ padding: "18px 4px", display: "grid", gap: 10 }}>
              <Skeleton w={`${w}%`} h={20} />
              <Skeleton w="38%" h={13} />
            </li>
          ))}
        </ul>
      </Loading>
    );
  }
  if (items.length === 0) return <EmptyState />;
  return (
    <>
      {items.length > 3 && (
        <input type="search" className={styles.search} placeholder="Поиск по названию" value={filter}
          onChange={(e) => setFilter(e.target.value)} aria-label="Поиск по блокнотам" />
      )}
      {shown.length === 0 && <p className="muted">Ничего не найдено.</p>}
      <ul className={styles.list}>
        {shown.map((n) => <NotebookRow key={n.id} n={n} onRename={onRename} onRemove={onRemove} />)}
      </ul>
    </>
  );
}

function NotebookRow({ n, onRename, onRemove }: { n: Notebook; onRename: (n: Notebook) => void; onRemove: (n: Notebook) => void }) {
  return (
    <li className={styles.item}>
      <Link href={`/app/n/${n.id}`} className={styles.itemLink}>
        <strong>{n.title}</strong>
        <span className="muted">
          {plural(n.source_count, "источник", "источника", "источников")} · {ROLE_RU[n.role]} · создан {formatDate(n.created_at)}
        </span>
      </Link>
      <div className={styles.itemActions}>
        {n.role !== "viewer" && (
          <button type="button" className={ui.linkBtn} onClick={() => onRename(n)} data-testid="nb-rename">Переименовать</button>
        )}
        <button type="button" className={ui.linkDanger} onClick={() => onRemove(n)} data-testid="nb-delete">
          {n.role === "owner" ? "Удалить" : "Покинуть"}
        </button>
      </div>
    </li>
  );
}

function EmptyState() {
  return (
    <div className={styles.empty}>
      <p><strong>Блокнотов пока нет.</strong></p>
      <ol>
        <li>Создайте блокнот, например «Трудовые договоры».</li>
        <li>Добавьте закон: ссылку на кодекс с adilet.zan.kz или текст.</li>
        <li>Добавьте договор (PDF, DOCX или текст) и нажмите «Проверка договора».</li>
      </ol>
    </div>
  );
}

function PlanAside({ usage }: { usage: Usage | null }) {
  const atLimit = usage ? usage.notebooks_used >= usage.notebooks_limit : false;
  return (
    <aside className={ui.card} aria-label="Тариф и лимиты">
      <div className={ui.cardHead}>
        <h2>Ваш тариф</h2>
        {usage && <span className={ui.badge} data-plan={usage.plan}>{PLAN_RU[usage.plan]}</span>}
      </div>
      {usage ? <UsageMeters usage={usage} /> : <MetersSkeleton />}
      {!usage ? (
        <Skeleton h={46} r={12} />
      ) : usage.plan === "free" ? (
        <>
          <p className={ui.hint}>{atLimit ? "Лимит блокнотов исчерпан. " : ""}На Pro — 50 блокнотов, 1 000 вопросов и 50 проверок в месяц.</p>
          <Link href="/billing/checkout?plan=pro" className="btn" data-testid="upgrade">Перейти на Pro</Link>
        </>
      ) : (
        <Link href="/app/account#billing" className="btn btn-quiet">Управлять подпиской</Link>
      )}
    </aside>
  );
}
