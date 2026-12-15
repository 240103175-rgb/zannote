"use client";

import { useEffect, useState } from "react";
import { api } from "./api/client";
import { TIERS, applyPlans, type Tier } from "./plans";

/** Plans as the admin set them (#265); the built-in TIERS until the API answers or if it fails. */
export function useTiers(): Tier[] {
  const [tiers, setTiers] = useState<Tier[]>(TIERS);
  useEffect(() => {
    let live = true;
    void api.GET("/v1/billing/plans").then(({ data }) => {
      if (live && data) setTiers(applyPlans(TIERS, data.items));
    });
    return () => { live = false; };
  }, []);
  return tiers;
}
