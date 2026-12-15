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

/** Tiers with the price and limits the admin set (#265); marketing extras stay as written. */
export function applyPlans(tiers: Tier[], plans: PlanNumbers[] | null | undefined): Tier[] {
  if (!plans?.length) return tiers;
  return tiers.map((t) => {
    const p = plans.find((x) => x.plan === t.plan);
    if (!p) return t;
    return {
      ...t,
      priceKzt: p.price_kzt,
      price: p.price_kzt === 0 ? "0 ₸" : `${num(p.price_kzt)} ₸ / мес`,
      items: [
        `${num(p.reviews)} ${plural(p.reviews, ["проверка договора", "проверки договоров", "проверок договоров"])} в месяц`,
        `${num(p.questions)} ${plural(p.questions, ["вопрос", "вопроса", "вопросов"])}`,
        `${num(p.notebooks)} ${plural(p.notebooks, ["блокнот", "блокнота", "блокнотов"])}`,
        ...t.items.slice(3),
      ],
    };
  });
}
