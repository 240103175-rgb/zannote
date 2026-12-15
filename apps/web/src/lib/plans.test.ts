import { describe, expect, it } from "vitest";
import { TIERS, applyPlans, plural } from "./plans";

describe("plans from the admin", () => {
  it("pluralises in Russian", () => {
    const f: [string, string, string] = ["вопрос", "вопроса", "вопросов"];
    expect([1, 2, 5, 11, 21, 22, 112].map((n) => plural(n, f))).toEqual(
      ["вопрос", "вопроса", "вопросов", "вопросов", "вопрос", "вопроса", "вопросов"]);
  });

  it("rewrites price and limits, keeps the extras", () => {
    const [free, pro] = applyPlans(TIERS, [
      { plan: "free", price_kzt: 0, questions: 21, notebooks: 1, reviews: 2 },
      { plan: "pro", price_kzt: 4990, questions: 1000, notebooks: 50, reviews: 50 },
    ]);
    expect(free!.items.slice(0, 3)).toEqual(["2 проверки договоров в месяц", "21 вопрос", "1 блокнот"]);
    expect(free!.items[3]).toBe(TIERS[0]!.items[3]);
    expect(pro!.price).toBe("4 990 ₸ / мес");
    expect(pro!.priceKzt).toBe(4990);
  });

  it("falls back to the built-in tiers", () => {
    expect(applyPlans(TIERS, null)).toBe(TIERS);
  });
});
