"use client";

import { useEffect } from "react";

/**
 * #301: scroll reveals that never hide content. Server HTML has everything visible; after
 * hydration, only [data-reveal] blocks still below the fold are marked "waiting" and fade in when
 * they scroll into view. No JS, reduced motion or no IntersectionObserver — nothing is hidden.
 */
export function Reveal() {
  useEffect(() => {
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const blocks = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          (e.target as HTMLElement).dataset.reveal = "shown";
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.08 },
    );
    for (const el of blocks) {
      if (el.getBoundingClientRect().top < window.innerHeight * 0.9) continue;
      el.dataset.reveal = "waiting";
      io.observe(el);
    }
    return () => io.disconnect();
  }, []);
  return null;
}
