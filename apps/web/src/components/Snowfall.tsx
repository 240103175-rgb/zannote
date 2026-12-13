"use client";

import { useEffect, useRef, useState } from "react";
import { usePrefs } from "@/lib/prefs";
import { seasonFor } from "@/lib/season";

type Flake = { x: number; y: number; r: number; vy: number; drift: number; phase: number };

/**
 * Light snow behind the hero during the New Year season. Sky-blue flakes (white would vanish on
 * the paper background), ~40 of them, drawn on one canvas; stops when the tab is hidden and is
 * not rendered at all for prefers-reduced-motion or when the visitor switched snow off.
 */
export function Snowfall({ count = 40, rgb = "0, 150, 185" }: { count?: number; rgb?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [allowed, setAllowed] = useState(false);
  const { snow } = usePrefs();
  const on = allowed && snow;

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setAllowed(!reduced && seasonFor(new Date()) === "newyear");
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!on || !canvas || !ctx) return;
    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const flakes: Flake[] = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1.2 + Math.random() * 2.4,
      vy: 0.25 + Math.random() * 0.55,
      drift: 0.3 + Math.random() * 0.6,
      phase: Math.random() * Math.PI * 2,
    }));
    let raf = 0;
    let t = 0;
    const frame = () => {
      t += 1;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.vy;
        f.x += Math.sin(t / 90 + f.phase) * f.drift * 0.35;
        if (f.y > h + 4) {
          f.y = -4;
          f.x = Math.random() * w;
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${0.12 + f.r / 9})`;
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [on, count, rgb]);

  if (!on) return null;
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      data-testid="snowfall"
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 0 }}
    />
  );
}
