"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { ActivityCard, AttentionCard, SavedCard } from "@/components/HomeOverview";
import home from "@/components/HomeOverview.module.css";
import { ErrorLine } from "@/components/ErrorLine";
import { MoreMenu, type MoreItem, type MoreMenuHandle } from "@/components/MoreMenu";
import { Loading, Skeleton } from "@/components/Skeleton";
import { SiteHeader } from "@/components/SiteHeader";
import { MetersSkeleton, UsageMeters } from "@/components/UsageMeters";
import { UserMenu } from "@/components/UserMenu";
import ui from "@/components/ui.module.css";
import { api, errorText, formatDate, type Dashboard, type Notebook, type Usage } from "@/lib/api/client";
import { summary } from "@/lib/dashboard";
import { hasSessionHint, useMe } from "@/lib/useMe";
import { useT } from "@/lib/i18n/client";
import { copyText, toast } from "@/lib/toast";
import { takeUndo, type Deleted } from "@/lib/undo";
import type { T } from "@/lib/i18n/core";
import type { components } from "@/lib/api/schema";
import styles from "./app.module.css";

type Trashed = components["schemas"]["TrashedNotebookOut"];

export default function Notebooks() {
  const { t, tn } = useT();
  const { me } = useMe();
  const [items, setItems] = useState<Notebook[] | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [title, setTitle] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState<Notebook | null>(null);
  const [removing, setRemoving] = useState<Notebook | null>(null);
  const [trash, setTrash] = useState<Trashed[]>([]);

  const load = useCallback(async () => {
    if (!hasSessionHint()) return; // useMe is already sending the guest to /login
    const [nb, us, d, tr] = await Promise.all([
      api.GET("/v1/notebooks"), api.GET("/v1/billing/usage"), api.GET("/v1/dashboard"), api.GET("/v1/notebooks/trash"),
    ]);
    setItems(nb.data?.items ?? []);
    setTrash(tr.data?.items ?? []);
    setUsage(us.data ?? null);
    // the overview is a bonus: if it fails, the notebooks still work
    setDash(d.data ?? EMPTY_DASH);
  }, []);
  useEffect(() => { void load(); }, [load]);
  // deleted from inside the notebook: the undo is offered here, where the user landed
  useEffect(() => {
    const d = takeUndo();
    // the toaster (in the layout, after the page) starts listening in its own effect: wait one tick
    if (d) setTimeout(() => offerUndo(d, t, load), 0);
  }, [t, load]);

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
            <h1>{t("dash.title")}</h1>
            <p className={styles.usage}>
              {me?.display_name ? t("dash.hello", { name: me.display_name }) : ""}{t("dash.lede")}
            </p>
            {dash && dash.notebooks > 0 && <p className={home.summary} data-testid="home-summary">{summary(dash, tn)}</p>}
          </div>
        </div>

        <div className={styles.layout}>
          <div>
            <AttentionCard d={dash} />
            <h2 className={styles.sectionHead}>{t("dash.notebooks")}</h2>
            <form className={styles.create} onSubmit={create}>
              <label htmlFor="nb-title" className="sr-only">{t("dash.nbName")}</label>
              <input id="nb-title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)}
                placeholder={t("dash.nbPlaceholder")} data-testid="nb-title" />
              <button className="btn" type="submit" data-testid="nb-create" disabled={busy} aria-busy={busy}>
                {busy ? t("dash.creating") : t("dash.create")}
              </button>
            </form>
            <ErrorLine text={err} />

            <NotebookList items={items} onRename={setRenaming} onRemove={setRemoving} />
            <TrashList items={trash} onRestored={load} />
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
  const { t } = useT();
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
    <Dialog title={t("dash.renameTitle")} onClose={onClose}>
      <form onSubmit={save} style={{ display: "grid", gap: 12 }}>
        <input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} aria-label={t("dash.name")} data-testid="rename-input" />
        {err && <p className="error" role="alert">{err}</p>}
        <div className={ui.row}>
          <button className="btn" type="submit" disabled={busy} aria-busy={busy} data-testid="rename-save">
            {busy ? t("common.saving") : t("common.save")}
          </button>
          <button className="btn btn-quiet" type="button" onClick={onClose}>{t("common.cancel")}</button>
        </div>
      </form>
    </Dialog>
  );
}

/** #317: a delete is one click away from being undone. */
function offerUndo(nb: Deleted, t: T, reload: () => Promise<void>) {
  toast(t("dash.deleted", { title: nb.title }), {
    label: t("common.undo"),
    run: async () => {
      const r = await api.POST("/v1/notebooks/{notebook_id}/restore", { params: { path: { notebook_id: nb.id } } });
      toast(r.error ? errorText(r.error) : t("dash.restored", { title: nb.title }));
      await reload();
    },
  });
}

function RemoveDialog({ nb, meId, onClose, onDone }: { nb: Notebook; meId: string; onClose: () => void; onDone: () => Promise<void> }) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { t } = useT();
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
    if (!owner) return toast(t("dash.left", { title: nb.title }));
    offerUndo(nb, t, onDone);
  }
  return (
    <Dialog title={owner ? t("dash.deleteTitle") : t("dash.leaveTitle")} onClose={onClose}>
      <p>
        {owner ? t("dash.deleteText", { title: nb.title }) : t("dash.leaveText", { title: nb.title })}
      </p>
      {err && <p className="error" role="alert">{err}</p>}
      <div className={ui.row}>
        <button className={`btn ${ui.btnDanger}`} type="button" onClick={() => void go()} disabled={busy} aria-busy={busy} data-testid="remove-confirm">
          {busy ? (owner ? t("dash.deleting") : t("dash.leaving")) : owner ? t("dash.delete") : t("dash.leave")}
        </button>
        <button className="btn btn-quiet" type="button" onClick={onClose}>{t("common.cancel")}</button>
      </div>
    </Dialog>
  );
}

const EMPTY_DASH: Dashboard = {
  notebooks: 0, sources: 0, questions: 0, reviews: 0, open_conflicts: 0, open_not_covered: 0, attention: [], activity: [], saved_articles: 0, saved: [],
};

function NotebookList({ items, onRename, onRemove }: {
  items: Notebook[] | null; onRename: (n: Notebook) => void; onRemove: (n: Notebook) => void;
}) {
  const { t } = useT();
  const [filter, setFilter] = useState("");
  const shown = useMemo(
    () => (items ?? []).filter((n) => n.title.toLowerCase().includes(filter.trim().toLowerCase())),
    [items, filter],
  );
  if (items === null) {
    return (
      <Loading label={t("dash.loading")}>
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
        <input type="search" className={styles.search} placeholder={t("dash.filter")} value={filter}
          onChange={(e) => setFilter(e.target.value)} aria-label={t("dash.filterLabel")} />
      )}
      {shown.length === 0 && <p className="muted">{t("dash.nothing")}</p>}
      <ul className={styles.list}>
        {shown.map((n) => <NotebookRow key={n.id} n={n} onRename={onRename} onRemove={onRemove} />)}
      </ul>
    </>
  );
}

function NotebookRow({ n, onRename, onRemove }: { n: Notebook; onRename: (n: Notebook) => void; onRemove: (n: Notebook) => void }) {
  const { t, tn, tag } = useT();
  const router = useRouter();
  const menu = useRef<MoreMenuHandle>(null);
  const href = `/app/n/${n.id}`;
  const items: MoreItem[] = [
    { label: t("more.open"), onSelect: () => router.push(href), testId: "nb-open" },
    { label: t("more.copyLink"), onSelect: () => void copyText(location.origin + href, t("more.linkCopied")), testId: "nb-copy-link" },
    ...(n.role !== "viewer" ? [{ label: t("dash.rename"), onSelect: () => onRename(n), testId: "nb-rename" }] : []),
    { label: n.role === "owner" ? t("dash.delete") : t("dash.leave"), onSelect: () => onRemove(n), danger: true, testId: "nb-delete" },
  ];
  return (
    <li className={styles.item} onContextMenu={(e) => { e.preventDefault(); menu.current?.open(); }}>
      <Link href={href} className={styles.itemLink}>
        <strong>{n.title}</strong>
        <span className="muted">
          {tn("cnt.source", n.source_count)} · {t(`role.${n.role}`)} · {t("dash.created", { date: formatDate(n.created_at, tag) })}
        </span>
      </Link>
      <MoreMenu ref={menu} name={n.title} items={items} testId="nb-menu" />
    </li>
  );
}

function EmptyState() {
  const { t } = useT();
  return (
    <div className={styles.empty}>
      <p><strong>{t("dash.empty")}</strong></p>
      <ol>
        <li>{t("dash.empty1")}</li>
        <li>{t("dash.empty2")}</li>
        <li>{t("dash.empty3")}</li>
      </ol>
    </div>
  );
}

/** #317: deleted notebooks, restorable for 30 days; folded away so it never crowds the list. */
function TrashList({ items, onRestored }: { items: Trashed[]; onRestored: () => Promise<void> }) {
  const { t, tag } = useT();
  const [busy, setBusy] = useState<string | null>(null);
  if (items.length === 0) return null;
  async function restore(nb: Trashed) {
    setBusy(nb.id);
    const { error } = await api.POST("/v1/notebooks/{notebook_id}/restore", { params: { path: { notebook_id: nb.id } } });
    setBusy(null);
    toast(error ? errorText(error) : t("dash.restored", { title: nb.title }));
    await onRestored();
  }
  return (
    <details className={styles.trash} data-testid="trash">
      <summary>{t("dash.trash")} · {items.length}</summary>
      <p className="muted">{t("dash.trashHint")}</p>
      <ul className={styles.list}>
        {items.map((nb) => (
          <li key={nb.id} className={styles.item}>
            <div className={styles.itemLink}>
              <strong>{nb.title}</strong>
              <span className="muted">{t("dash.deletedOn", { date: formatDate(nb.deleted_at, tag) })}</span>
            </div>
            <div className={styles.itemActions}>
              <button type="button" className={ui.linkBtn} onClick={() => void restore(nb)} disabled={busy === nb.id}
                aria-busy={busy === nb.id} data-testid="trash-restore">{t("dash.restore")}</button>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}

function PlanAside({ usage }: { usage: Usage | null }) {
  const { t } = useT();
  const atLimit = usage ? usage.notebooks_used >= usage.notebooks_limit : false;
  return (
    <aside className={ui.card} aria-label={t("dash.planCard")}>
      <div className={ui.cardHead}>
        <h2>{t("dash.yourPlan")}</h2>
        {usage && <span className={ui.badge} data-plan={usage.plan}>{t(`plan.${usage.plan}`)}</span>}
      </div>
      {usage ? <UsageMeters usage={usage} /> : <MetersSkeleton />}
      {!usage ? (
        <Skeleton h={46} r={12} />
      ) : usage.plan === "free" ? (
        <>
          <p className={ui.hint}>{atLimit ? t("dash.limitReached") : ""}{t("dash.proPitch")}</p>
          <Link href="/billing/checkout?plan=pro" className="btn" data-testid="upgrade">{t("dash.toPro")}</Link>
        </>
      ) : (
        <Link href="/app/account#billing" className="btn btn-quiet">{t("dash.manage")}</Link>
      )}
    </aside>
  );
}
