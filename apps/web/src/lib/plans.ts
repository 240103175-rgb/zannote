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
