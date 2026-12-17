"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuditPanel, HealthPanel, MetaPanel } from "@/components/admin/AdminOps";
import { FunnelPanel } from "@/components/admin/FunnelPanel";
import { LandingEditor, LibraryEditor, PlansEditor, StatsPanel } from "@/components/admin/AdminSections";
import { SiteHeader } from "@/components/SiteHeader";
import { Skeleton } from "@/components/Skeleton";
import ui from "@/components/ui.module.css";
import { api } from "@/lib/api/client";
import { copyText } from "@/lib/toast";
import styles from "./admin.module.css";

const TABS = [
  { id: "stats", label: "Статистика" },
  { id: "funnel", label: "Воронка" },
  { id: "landing", label: "Тексты главной" },
  { id: "plans", label: "Тарифы" },
  { id: "library", label: "Библиотека законов" },
  { id: "meta", label: "Сведения об актах" },
  { id: "audit", label: "Журнал изменений" },
  { id: "health", label: "Здоровье системы" },
] as const;
type TabId = (typeof TABS)[number]["id"];
const PANELS: Record<TabId, () => React.ReactNode> = {
  stats: () => <StatsPanel />, funnel: () => <FunnelPanel />, landing: () => <LandingEditor />,
  plans: () => <PlansEditor />, library: () => <LibraryEditor />, meta: () => <MetaPanel />,
  audit: () => <AuditPanel />, health: () => <HealthPanel />,
};

type Gate = { state: "checking" } | { state: "ok" } | { state: "denied"; id: string | null };

/** Separate admin login (#319): the editors open only with a valid admin session; else -> /admin/login. */
function useAdminGate(): Gate {
  const router = useRouter();
  const [gate, setGate] = useState<Gate>({ state: "checking" });
  useEffect(() => {
    void (async () => {
      const { response } = await api.GET("/v1/admin/session");
      if (response.ok) return setGate({ state: "ok" });
      if (response.status === 403) {
        const { data } = await api.GET("/v1/me");
        return setGate({ state: "denied", id: data?.id ?? null });
      }
      router.replace("/admin/login");
    })().catch(() => router.replace("/admin/login"));
  }, [router]);
  return gate;
}

async function leaveAdmin() {
  await api.DELETE("/v1/admin/session").catch(() => undefined);
  window.location.assign("/admin/login");
}

/** Admin area (#265): only accounts listed in ZN_ADMINS on the server, after the admin login, see the editors. */
export default function Admin() {
  const gate = useAdminGate();
  const [tab, setTab] = useState<TabId>("stats");
  return (
    <>
      <SiteHeader right={
        <div className={ui.row}>
          <Link href="/app" className="btn btn-quiet hide-sm">В кабинет</Link>
          {gate.state === "ok" && (
            <button type="button" className="btn btn-quiet" onClick={() => void leaveAdmin()} data-testid="admin-logout">
              Выйти из админки
            </button>
          )}
        </div>
      } />
      <main id="main" className={`wrap ${styles.page}`} data-testid="admin">
        <h1>Админка</h1>
        {gate.state === "checking" ? (
          <Skeleton h={120} />
        ) : gate.state === "denied" ? (
          <NotAdmin id={gate.id} />
        ) : (
          <>
            <div className={styles.tabs} role="tablist" aria-label="Разделы админки">
              {TABS.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
                  data-testid={`admin-tab-${t.id}`} onClick={() => setTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>
            <div role="tabpanel">{PANELS[tab]()}</div>
          </>
        )}
      </main>
    </>
  );
}

/** Not an admin: say how to become one, with the id the owner adds to ZN_ADMINS. */
function NotAdmin({ id }: { id: string | null }) {
  if (!id) {
    return (
      <section className={ui.card} data-testid="admin-denied">
        <h2>Нет доступа</h2>
        <p className={ui.hint}>Этот аккаунт не администратор. <Link href="/app">Вернуться в кабинет</Link></p>
      </section>
    );
  }
  return (
    <section className={ui.card} data-testid="admin-denied">
      <h2>Нет доступа</h2>
      <p className={ui.hint}>
        Админка открыта только аккаунтам, которые указаны в настройках сервера (ZN_ADMINS). Чтобы
        стать администратором, передайте владельцу сайта ID вашего аккаунта:
      </p>
      <div className={ui.row}>
        <code className={styles.id} data-testid="admin-my-id">{id}</code>
        <button type="button" className={`btn btn-quiet ${ui.btnSmall}`} onClick={() => void copyText(id, "ID скопирован")}>
          Скопировать
        </button>
      </div>
    </section>
  );
}
