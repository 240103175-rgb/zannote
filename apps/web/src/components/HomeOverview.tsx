"use client";

/** The signed-in home (#290): what still needs a decision, and what happened recently. */
import Link from "next/link";
import ui from "@/components/ui.module.css";
import { Loading, Skeleton } from "@/components/Skeleton";
import type { Dashboard } from "@/lib/api/client";
import { ACTIVITY_RU, ATTENTION_RU, activityHref, attentionHref, attentionLead, when } from "@/lib/dashboard";
import styles from "./HomeOverview.module.css";

export function AttentionCard({ d }: { d: Dashboard | null }) {
  if (!d) return <Loading label="Загружаем замечания…"><Skeleton h={120} r={16} /></Loading>;
  // nothing to show before the first notebook: the empty state below already explains the steps
  if (d.notebooks === 0) return null;
  const rest = d.open_conflicts + d.open_not_covered - d.attention.length;
  return (
    <section className={`${ui.card} ${styles.attention}`} aria-labelledby="attention-h" data-testid="attention"
      data-open={d.open_conflicts + d.open_not_covered}>
      <div className={ui.cardHead}>
        <h2 id="attention-h">Требует внимания</h2>
        {d.open_conflicts > 0 && <span className={ui.badge} data-tone="warn">{d.open_conflicts}</span>}
      </div>
      <p className={ui.hint} data-testid="attention-lead">{attentionLead(d)}</p>
      {d.attention.length > 0 && (
        <ul className={styles.list}>
          {d.attention.map((a) => (
            <li key={a.finding_id}>
              <Link href={attentionHref(a)} className={styles.row} data-testid="attention-item" data-verdict={a.verdict}>
                <span className={styles.tag} data-verdict={a.verdict}>{ATTENTION_RU[a.verdict] ?? a.verdict}</span>
                <span className={styles.main}>
                  <strong>{a.path.split(" > ").at(-1)} · {a.source_title}</strong>
                  <span className={styles.sub}>{section(a.path)}«{a.notebook_title}»</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {rest > 0 && <p className={ui.hint}>И ещё {rest} — остальные в проверках договоров внутри блокнотов.</p>}
    </section>
  );
}

export function ActivityCard({ d }: { d: Dashboard | null }) {
  return (
    <section className={ui.card} aria-labelledby="activity-h" data-testid="activity">
      <h2 id="activity-h">Последние действия</h2>
      {!d ? (
        <Loading label="Загружаем последние действия…">
          <div style={{ display: "grid", gap: 12 }} aria-hidden="true">
            {[80, 64, 72].map((w) => <Skeleton key={w} w={`${w}%`} h={14} />)}
          </div>
        </Loading>
      ) : d.activity.length === 0 ? (
        <p className={ui.hint}>Здесь появятся ваши вопросы, документы и проверки.</p>
      ) : (
        <ul className={styles.list}>
          {d.activity.map((a) => (
            <li key={`${a.kind}-${a.id}`}>
              <Link href={activityHref(a)} className={styles.row} data-testid="activity-item" data-kind={a.kind}>
                <span className={styles.main}>
                  <span className={styles.sub}>{ACTIVITY_RU[a.kind]} · {when(a.created_at)}</span>
                  <strong className={styles.clamp}>{a.title}</strong>
                  <span className={styles.sub}>«{a.notebook_title}»</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** "1. Рабочее время > п. 1.1" -> "1. Рабочее время · " (the clause number is shown in bold). */
function section(path: string): string {
  const parent = path.split(" > ").slice(0, -1).join(" › ");
  return parent ? `${parent} · ` : "";
}
