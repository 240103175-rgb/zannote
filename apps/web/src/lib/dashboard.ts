/** The signed-in home (#290): links and labels for "needs attention" and recent activity. */
import type { ActivityItem, AttentionItem, Dashboard } from "./api/client";
import { plural } from "./text";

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
export function summary(d: Dashboard): string {
  return [
    plural(d.notebooks, "блокнот", "блокнота", "блокнотов"),
    plural(d.sources, "документ", "документа", "документов"),
    plural(d.questions, "вопрос", "вопроса", "вопросов"),
    plural(d.reviews, "проверка", "проверки", "проверок"),
  ].join(" · ");
}

/** What the "needs attention" card says above its list. */
export function attentionLead(d: Dashboard): string {
  if (d.reviews === 0) return "Проверьте договор — здесь появятся пункты, которые нарушают закон.";
  const open = d.open_conflicts + d.open_not_covered;
  if (open === 0) return "Все замечания разобраны.";
  const parts = [];
  if (d.open_conflicts) parts.push(plural(d.open_conflicts, "нарушение", "нарушения", "нарушений"));
  if (d.open_not_covered) parts.push(`${plural(d.open_not_covered, "пункт", "пункта", "пунктов")} без нормы`);
  return `Не разобрано: ${parts.join(" и ")}.`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "только что", "5 мин назад", "сегодня в 14:05", "вчера в 09:30", "13 декабря". */
export function when(iso: string, now: Date = new Date()): string {
  const t = new Date(iso);
  const min = Math.floor((now.getTime() - t.getTime()) / 60000);
  if (min < 1) return "только что";
  if (min < 60) return `${min} мин назад`;
  const time = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(t)) / 86400000);
  if (days === 0) return `сегодня в ${time}`;
  if (days === 1) return `вчера в ${time}`;
  return t.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}
