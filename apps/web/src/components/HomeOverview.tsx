"use client";

/** The signed-in home (#290): what still needs a decision, and what happened recently. */
import Link from "next/link";
import ui from "@/components/ui.module.css";
import { Loading, Skeleton } from "@/components/Skeleton";
import type { Dashboard } from "@/lib/api/client";
import { activityHref, attentionHref, attentionLead, when } from "@/lib/dashboard";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/core";
import { SAVED_PAGE, articleLabel, savedHref } from "@/lib/saved";
import styles from "./HomeOverview.module.css";

export function AttentionCard({ d }: { d: Dashboard | null }) {
  const { t, tn } = useT();
  if (!d) return <Loading label={t("ov.loadingAttention")}><Skeleton h={120} r={16} /></Loading>;
  // nothing to show before the first notebook: the empty state below already explains the steps
  if (d.notebooks === 0) return null;
  const rest = d.open_conflicts + d.open_not_covered - d.attention.length;
  return (
    <section className={`${ui.card} ${styles.attention}`} aria-labelledby="attention-h" data-testid="attention"
      data-open={d.open_conflicts + d.open_not_covered}>
      <div className={ui.cardHead}>
        <h2 id="attention-h">{t("ov.attention")}</h2>
        {d.open_conflicts > 0 && <span className={ui.badge} data-tone="warn">{d.open_conflicts}</span>}
      </div>
      <p className={ui.hint} data-testid="attention-lead">{attentionLead(d, t, tn)}</p>
      {d.attention.length > 0 && (
        <ul className={styles.list}>
          {d.attention.map((a) => (
            <li key={a.finding_id}>
              <Link href={attentionHref(a)} className={styles.row} data-testid="attention-item" data-verdict={a.verdict}>
                <span className={styles.tag} data-verdict={a.verdict}>{t(`att.${a.verdict}` as Key)}</span>
                <span className={styles.main}>
                  <strong data-content>{a.path.split(" > ").at(-1)} · {a.source_title}</strong>
                  <span className={styles.sub} data-content>{section(a.path)}«{a.notebook_title}»</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {rest > 0 && <p className={ui.hint}>{t("ov.more", { n: rest })}</p>}
    </section>
  );
}

export function ActivityCard({ d }: { d: Dashboard | null }) {
  const { t, tag } = useT();
  return (
    <section className={ui.card} aria-labelledby="activity-h" data-testid="activity">
      <h2 id="activity-h">{t("ov.activity")}</h2>
      {!d ? (
        <Loading label={t("ov.loadingActivity")}>
          <div style={{ display: "grid", gap: 12 }} aria-hidden="true">
            {[80, 64, 72].map((w) => <Skeleton key={w} w={`${w}%`} h={14} />)}
          </div>
        </Loading>
      ) : d.activity.length === 0 ? (
        <p className={ui.hint}>{t("ov.activityEmpty")}</p>
      ) : (
        <ul className={styles.list}>
          {d.activity.map((a) => (
            <li key={`${a.kind}-${a.id}`}>
              <Link href={activityHref(a)} className={styles.row} data-testid="activity-item" data-kind={a.kind}>
                <span className={styles.main}>
                  <span className={styles.sub}>{t(`act.${a.kind}`)} · {when(a.created_at, new Date(), t, tag)}</span>
                  <strong className={styles.clamp} data-content>{a.title}</strong>
                  <span className={styles.sub} data-content>«{a.notebook_title}»</span>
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

/** The latest saved law articles (#294); the full list lives in the library. */
export function SavedCard({ d }: { d: Dashboard | null }) {
  const { t } = useT();
  if (!d) return null;
  return (
    <section className={ui.card} aria-labelledby="saved-h" data-testid="home-saved">
      <div className={ui.cardHead}>
        <h2 id="saved-h">{t("ov.saved")}</h2>
        {d.saved_articles > 0 && <Link href={SAVED_PAGE} className={ui.linkBtn} data-testid="home-saved-all">{t("ov.all", { n: d.saved_articles })}</Link>}
      </div>
      {d.saved.length === 0 ? (
        <p className={ui.hint}>
          {t("ov.savedEmptyA")} <Link href="/library">{t("ov.savedEmptyLink")}</Link> {t("ov.savedEmptyB")}
        </p>
      ) : (
        <ul className={styles.list}>
          {d.saved.map((s) => (
            <li key={s.id}>
              <Link href={savedHref(s)} className={styles.row} data-testid="home-saved-item">
                <span className={styles.main}>
                  <strong className={styles.clamp} data-content>{articleLabel(s.path)}</strong>
                  <span className={styles.sub} data-content>{s.law_title}{s.note ? ` · ${s.note}` : ""}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
