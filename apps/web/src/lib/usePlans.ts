"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "./api/client";
import { useT } from "./i18n/client";
import { applyPlans, localTiers, type PlanNumbers, type Tier } from "./plans";

/**
 * Plans as the admin set them (#265), in the visitor's language (#323); the built-in numbers
 * until the API answers or if it fails.
 */
export function useTiers(): Tier[] {
  const { t, tn } = useT();
  const [plans, setPlans] = useState<PlanNumbers[] | null>(null);
  useEffect(() => {
    let live = true;
    void api.GET("/v1/billing/plans").then(({ data }) => {
      if (live && data) setPlans(data.items as PlanNumbers[]);
    });
    return () => { live = false; };
  }, []);
  return useMemo(() => {
    const base = localTiers(t);
    // the built-in numbers in this language too, before the API answers
    const builtIn: PlanNumbers[] = [
      { plan: "free", price_kzt: 0, questions: 50, notebooks: 3, reviews: 3 },
      { plan: "pro", price_kzt: 3990, questions: 1000, notebooks: 50, reviews: 50 },
      { plan: "team", price_kzt: 14990, questions: 5000, notebooks: 200, reviews: 300 },
    ];
    return applyPlans(base, plans ?? builtIn, { t, tn });
  }, [plans, t, tn]);
}
