"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/client";
import type { T } from "@/lib/i18n/core";
import styles from "./HeroPanels.module.css";

/**
 * #301: five floating panels under the hero headline. Each one is a small drawing of a real part
 * of ZanNote and opens it: no panel promises a feature the product does not have. The drawings are
 * decorative (aria-hidden); the link's name is the panel title plus its one-line description.
 * Motion: a staggered entrance, a slow independent float, a little pointer parallax and a lift
 * on hover/focus. All of it is CSS; this component only feeds the pointer position into two
 * custom properties, and does nothing for reduced motion or touch-only devices.
 */

type Panel = { key: string; href: string; title: string; text: string; art: React.ReactNode };

function Lines({ n, short }: { n: number; short?: number[] }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <i key={i} className={styles.line} style={{ width: `${short?.includes(i) ? 55 : 92 - (i % 3) * 9}%` }} />
      ))}
    </>
  );
}

const panels = (t: T): Panel[] => [
  {
    key: "library",
    href: "/library",
    title: t("hp.library"),
    text: t("hp.libraryText"),
    art: (
      <div className={styles.artLaw}>
        <span className={styles.search}>{t("hp.labourCode")}</span>
        {[33, 36, 68, 87].map((n) => t("hp.article", { n })).map((a, i) => (
          <span key={a} className={styles.article} data-on={i === 1 || undefined}>
            <b>{a}</b>
            <i className={styles.line} style={{ width: `${70 - i * 8}%` }} />
          </span>
        ))}
      </div>
    ),
  },
  {
    key: "contract",
    href: "/#contract",
    title: t("hp.contract"),
    text: t("hp.contractText"),
    art: (
      <div className={styles.artDoc}>
        <Lines n={3} short={[2]} />
        <i className={`${styles.line} ${styles.breach}`} />
        <Lines n={2} />
        <i className={`${styles.line} ${styles.marker}`} />
        <Lines n={2} short={[1]} />
        <span className={styles.chip}>{t("hp.art36")}</span>
      </div>
    ),
  },
  {
    key: "ask",
    href: "/#how",
    title: t("hp.ask"),
    text: t("hp.askText"),
    art: (
      <div className={styles.artAsk}>
        <span className={styles.bubble}>{t("hp.askBubble")}</span>
        <div className={styles.answer}>
          <Lines n={3} short={[2]} />
          <span className={styles.cites}><b>1</b><b>2</b></span>
        </div>
        <span className={styles.source}><i />{t("hp.askSource")}</span>
      </div>
    ),
  },
  {
    key: "saved",
    href: "/library/saved",
    title: t("hp.saved"),
    text: t("hp.savedText"),
    art: (
      <div className={styles.artSaved}>
        {[0, 1, 2].map((i) => (
          <span key={i} className={styles.card} style={{ "--k": i } as React.CSSProperties}>
            <b>★</b>
            <Lines n={2} short={[1]} />
          </span>
        ))}
      </div>
    ),
  },
  {
    key: "workspace",
    href: "/app",
    title: t("hp.desk"),
    text: t("hp.deskText"),
    art: (
      <div className={styles.artDesk}>
        <span className={styles.tile} data-wide>
          <b>{t("hp.attention")}</b>
          <Lines n={2} short={[1]} />
        </span>
        <span className={styles.tile}><b className={styles.num}>12</b></span>
        <span className={styles.tile}><b className={styles.num}>4</b></span>
        <span className={styles.bars}>{[40, 72, 55, 90, 64].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</span>
      </div>
    ),
  },
];

export function HeroPanels() {
  const { t } = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
    let frame = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.setProperty("--px", ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
        el.style.setProperty("--py", ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => { cancelAnimationFrame(frame); window.removeEventListener("pointermove", move); };
  }, []);

  return (
    <div ref={ref} className={styles.stage} data-testid="hero-panels">
      <ul className={styles.row}>
        {panels(t).map((p, i) => (
          <li key={p.key} className={styles.slot} style={{ "--i": i } as React.CSSProperties}>
            <Link href={p.href} className={styles.panel} data-testid={`hero-panel-${p.key}`}>
              <span className={styles.enter}>
                <span className={styles.float}>
                  <span className={styles.glass}>
                    <span className={styles.art} aria-hidden="true">{p.art}</span>
                    <span className={styles.caption}>
                      <strong>{p.title}</strong>
                      <span>{p.text}</span>
                      <svg className={styles.go} viewBox="0 0 20 20" aria-hidden="true">
                        <path d="M5 10h10M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                  </span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
