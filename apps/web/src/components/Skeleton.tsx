import type { CSSProperties, ReactNode } from "react";

/** A grey placeholder that shimmers while its content loads (a soft pulse under reduced motion). */
export function Skeleton({ w = "100%", h = "0.9em", r, style }: {
  w?: number | string; h?: number | string; r?: number | string; style?: CSSProperties;
}) {
  return <span aria-hidden="true" className="skeleton" style={{ width: w, height: h, borderRadius: r, ...style }} />;
}

/** Placeholder lines of text; the last one is shorter, like the end of a paragraph. */
export function SkeletonText({ lines = 3, gap = 10, h = "0.85em" }: { lines?: number; gap?: number; h?: string }) {
  return (
    <span aria-hidden="true" style={{ display: "grid", gap }}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} h={h} w={i === lines - 1 && lines > 1 ? "62%" : `${96 - (i % 3) * 6}%`} />
      ))}
    </span>
  );
}

/**
 * Wraps placeholders: sighted users see the shimmer, screen readers hear the label once
 * ("Загружаем блокноты…") instead of a run of empty boxes.
 */
export function Loading({ label, children, className, style }: {
  label: string; children: ReactNode; className?: string; style?: CSSProperties;
}) {
  return (
    <div role="status" aria-live="polite" className={className} style={style} data-testid="loading">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Inline spinner in the current text colour; pair it with visible text that says what is happening. */
export function Spinner({ size }: { size?: number | string }) {
  return <span aria-hidden="true" className="spinner" style={size ? { width: size, height: size } : undefined} />;
}
