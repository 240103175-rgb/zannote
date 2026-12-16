"use client";

import Link from "next/link";
import { useState } from "react";
import { FunnelPanel } from "@/components/admin/FunnelPanel";
import { LandingEditor, LibraryEditor, PlansEditor, StatsPanel } from "@/components/admin/AdminSections";
import { SiteHeader } from "@/components/SiteHeader";
import { Skeleton } from "@/components/Skeleton";
import { UserMenu } from "@/components/UserMenu";
import ui from "@/components/ui.module.css";
import { copyText } from "@/lib/toast";
import { useMe } from "@/lib/useMe";
import styles from "./admin.module.css";

const TABS = [
  { id: "stats", label: "Статистика" },
  { id: "funnel", label: "Воронка" },
  { id: "landing", label: "Тексты главной" },
  { id: "plans", label: "Тарифы" },
  { id: "library", label: "Библиотека законов" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** Admin area (#265): only accounts listed in ZN_ADMINS on the server see the editors. */
export default function Admin() {
  const { me } = useMe();
  const [tab, setTab] = useState<TabId>("stats");
  return (
    <>
      <SiteHeader right={<UserMenu me={me} extra={<Link href="/app" className="hide-sm">Мои блокноты</Link>} />} />
      <main id="main" className={`wrap ${styles.page}`} data-testid="admin">
        <h1>Админка</h1>
        {!me ? (
          <Skeleton h={120} />
        ) : !me.is_admin ? (
          <NotAdmin id={me.id} />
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
            <div role="tabpanel">
              {tab === "stats" && <StatsPanel />}
              {tab === "funnel" && <FunnelPanel />}
              {tab === "landing" && <LandingEditor />}
              {tab === "plans" && <PlansEditor />}
              {tab === "library" && <LibraryEditor />}
            </div>
          </>
        )}
      </main>
    </>
  );
}

/** Not an admin: say how to become one, with the id the owner adds to ZN_ADMINS. */
function NotAdmin({ id }: { id: string }) {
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
