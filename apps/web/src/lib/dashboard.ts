/** The signed-in home (#290): links and labels for "needs attention" and recent activity. */
import type { ActivityItem, AttentionItem, Dashboard } from "./api/client";
import { makeT, makeTN, type T, type TN } from "./i18n/core";

const RU_T = makeT("ru");
const RU_TN = makeTN("ru");

/** Opens the review filtered to undecided findings of this verdict and scrolls to the finding. */
export function attentionHref(a: AttentionItem): string {
  const q = new URLSearchParams({ tab: "review", review: a.review_id, show: a.verdict, status: "open", finding: a.finding_id });
  return `/app/n/${a.notebook_id}?${q}`;
}

export function activityHref(a: ActivityItem): string {
  const nb = `/app/n/${a.notebook_id}`;
  if (a.kind === "review") return `${nb}?tab=review&review=${a.id}`;
  if (a.kind === "question" && a.answer_id) return `${nb}?answer=${a.answer_id}`;
  return nb;
}

export const ACTIVITY_RU: Record<ActivityItem["kind"], string> = {
  question: "Вопрос",
  source: "Документ",
  review: "Проверка",
};

export const ATTENTION_RU: Record<string, string> = { conflict: "Нарушение", not_covered: "Нормы нет" };

/** "1 блокнот · 2 документа · 1 вопрос · 0 проверок" */
export function summary(d: Dashboard, tn: TN = RU_TN): string {
  return [
    tn("cnt.notebook", d.notebooks),
    tn("cnt.document", d.sources),
    tn("cnt.question", d.questions),
    tn("cnt.review", d.reviews),
  ].join(" · ");
}

/** What the "needs attention" card says above its list. */
export function attentionLead(d: Dashboard, t: T = RU_T, tn: TN = RU_TN): string {
  if (d.reviews === 0) return t("att.leadNone");
  const open = d.open_conflicts + d.open_not_covered;
  if (open === 0) return t("att.leadDone");
  const parts = [];
  if (d.open_conflicts) parts.push(tn("cnt.conflict", d.open_conflicts));
  if (d.open_not_covered) parts.push(t("att.noRule", { n: tn("cnt.clause", d.open_not_covered) }));
  return t("att.leadOpen", { list: parts.join(t("att.and")) });
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "только что", "5 мин назад", "сегодня в 14:05", "вчера в 09:30", "13 декабря". */
export function when(iso: string, now: Date = new Date(), tr: T = RU_T, tag = "ru-RU"): string {
  const t = new Date(iso);
  const min = Math.floor((now.getTime() - t.getTime()) / 60000);
  if (min < 1) return tr("when.now");
  if (min < 60) return tr("when.min", { n: min });
  const time = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(t)) / 86400000);
  if (days === 0) return tr("when.today", { time });
  if (days === 1) return tr("when.yesterday", { time });
  return t.toLocaleDateString(tag, { day: "numeric", month: "long" });
}
