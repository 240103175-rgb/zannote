import { describe, expect, it } from "vitest";
import type { ActivityItem, AttentionItem, Dashboard } from "./api/client";
import { activityHref, attentionHref, attentionLead, summary, when } from "./dashboard";

const base: Dashboard = {
  notebooks: 1, sources: 2, questions: 1, reviews: 0,
  open_conflicts: 0, open_not_covered: 0, attention: [], activity: [], saved_articles: 0, saved: [],
};
const act = (kind: ActivityItem["kind"], answer_id: string | null = null): ActivityItem => ({
  kind, id: "x1", notebook_id: "nb", notebook_title: "Кадры", title: "t", created_at: "2026-12-16T10:00:00Z", answer_id,
});

describe("dashboard", () => {
  it("links a finding to its filtered review", () => {
    const a: AttentionItem = {
      finding_id: "f1", review_id: "r1", notebook_id: "nb", notebook_title: "Кадры",
      source_title: "Договор", path: "1 > п. 1.1", verdict: "conflict",
    };
    expect(attentionHref(a)).toBe("/app/n/nb?tab=review&review=r1&show=conflict&status=open&finding=f1");
  });

  it("links activity to the answer, the review or the notebook", () => {
    expect(activityHref(act("question", "a1"))).toBe("/app/n/nb?answer=a1");
    expect(activityHref(act("question"))).toBe("/app/n/nb");
    expect(activityHref(act("review"))).toBe("/app/n/nb?tab=review&review=x1");
    expect(activityHref(act("source"))).toBe("/app/n/nb");
  });

  it("summarises counts with Russian plurals", () => {
    expect(summary({ ...base, notebooks: 21, sources: 3, questions: 5, reviews: 0 }))
      .toBe("21 блокнот · 3 документа · 5 вопросов · 0 проверок");
  });

  it("says what is left to resolve", () => {
    expect(attentionLead(base)).toMatch(/^Проверьте договор/);
    expect(attentionLead({ ...base, reviews: 2 })).toBe("Все замечания разобраны.");
    expect(attentionLead({ ...base, reviews: 1, open_conflicts: 2, open_not_covered: 1 }))
      .toBe("Не разобрано: 2 нарушения и 1 пункт без нормы.");
    expect(attentionLead({ ...base, reviews: 1, open_not_covered: 5 })).toBe("Не разобрано: 5 пунктов без нормы.");
  });

  it("formats times relative to now", () => {
    const now = new Date(2026, 11, 16, 15, 0);
    expect(when(new Date(2026, 11, 16, 14, 59, 40).toISOString(), now)).toBe("только что");
    expect(when(new Date(2026, 11, 16, 14, 45).toISOString(), now)).toBe("15 мин назад");
    expect(when(new Date(2026, 11, 16, 9, 5).toISOString(), now)).toBe("сегодня в 09:05");
    expect(when(new Date(2026, 11, 15, 23, 30).toISOString(), now)).toBe("вчера в 23:30");
    expect(when(new Date(2026, 11, 2, 12, 0).toISOString(), now)).toBe("2 декабря");
  });
});
