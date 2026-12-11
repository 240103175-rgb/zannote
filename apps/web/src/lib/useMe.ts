"use client";

import { useEffect, useState } from "react";
import { api, type User } from "./api/client";

export function useMe(): { me: User | null; loading: boolean } {
  const [me, setMe] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api.GET("/v1/me").then(({ data, response }) => {
      if (response.status === 401) window.location.href = "/login";
      setMe(data ?? null);
      setLoading(false);
    });
  }, []);
  return { me, loading };
}
