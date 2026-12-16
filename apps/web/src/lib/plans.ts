import type { T, TN } from "./i18n/core";

export type PlanId = "free" | "pro" | "team";

export const TIERS: { plan: PlanId; name: string; price: string; priceKzt: number; note: string; items: string[] }[] = [
  {
    plan: "free",
    name: "Бесплатно",
    price: "0 ₸",
    priceKzt: 0,
    note: "чтобы проверить на своих документах",
    items: ["3 проверки договоров в месяц", "50 вопросов", "3 блокнота", "Кодексы с adilet.zan.kz, PDF и DOCX"],
  },
  {
    plan: "pro",
    name: "Pro",
    price: "3 990 ₸ / мес",
    priceKzt: 3990,
    note: "для бухгалтера, кадровика, юриста",
    items: ["50 проверок договоров в месяц", "1 000 вопросов", "50 блокнотов", "Вопросы из Telegram"],
  },
  {
    plan: "team",
    name: "Команда",
    price: "14 990 ₸ / мес",
    priceKzt: 14990,
    note: "до 5 человек в компании",
    items: ["300 проверок договоров в месяц", "5 000 вопросов", "200 общих блокнотов", "Роли: редактор и читатель", "Счёт на ТОО"],
  },
];

export const RANK: Record<PlanId, number> = { free: 0, pro: 1, team: 2 };

export type Tier = (typeof TIERS)[number];
export type PlanNumbers = { plan: PlanId; price_kzt: number; questions: number; notebooks: number; reviews: number };

/** Russian plural: 1 вопрос, 2 вопроса, 5 вопросов. */
export function plural(n: number, [one, few, many]: [string, string, string]): string {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

const num = (n: number) => n.toLocaleString("ru-RU").replace(/ /g, " ");

/** The same tiers in the visitor's language (#323); numbers stay those of TIERS until applyPlans. */
export function localTiers(t: T): Tier[] {
  const extras: Record<PlanId, string[]> = {
    free: [t("tier.sources")], pro: [t("tier.telegram")], team: [t("tier.roles"), t("tier.invoice")],
  };
  return TIERS.map((tier) => ({
    ...tier,
    name: t(`tier.${tier.plan}`),
    note: t(`tier.${tier.plan}Note`),
    items: [...tier.items.slice(0, 3), ...extras[tier.plan]],
  }));
}

type Words = { t: T; tn: TN };

/** Tiers with the price and limits the admin set (#265); marketing extras stay as written. */
export function applyPlans(tiers: Tier[], plans: PlanNumbers[] | null | undefined, words?: Words): Tier[] {
  if (!plans?.length) return tiers;
  return tiers.map((t) => {
    const p = plans.find((x) => x.plan === t.plan);
    if (!p) return t;
    return {
      ...t,
      priceKzt: p.price_kzt,
      price: p.price_kzt === 0 ? "0 ₸" : words ? words.t("tier.perMonth", { price: num(p.price_kzt) }) : `${num(p.price_kzt)} ₸ / мес`,
      items: words ? [
        words.t("tier.reviewsMonth", { count: words.tn("cnt.contractReview", p.reviews) }),
        words.tn("cnt.question", p.questions),
        words.tn("cnt.notebook", p.notebooks),
        ...t.items.slice(3),
      ] : [
        `${num(p.reviews)} ${plural(p.reviews, ["проверка договора", "проверки договоров", "проверок договоров"])} в месяц`,
        `${num(p.questions)} ${plural(p.questions, ["вопрос", "вопроса", "вопросов"])}`,
        `${num(p.notebooks)} ${plural(p.notebooks, ["блокнот", "блокнота", "блокнотов"])}`,
        ...t.items.slice(3),
      ],
    };
  });
}
