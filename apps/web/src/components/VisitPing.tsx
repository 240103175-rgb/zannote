"use client";

import { useEffect } from "react";
import { api } from "@/lib/api/client";
import { reportVisit } from "@/lib/visit";

/** Counts the first visit of this browser for the acquisition funnel. Renders nothing. */
export function VisitPing() {
  useEffect(() => {
    void reportVisit(async (visitor_id, tags) => {
      const { response } = await api.POST("/v1/visits", { body: { visitor_id, ...tags } });
      return response.ok;
    });
  }, []);
  return null;
}
