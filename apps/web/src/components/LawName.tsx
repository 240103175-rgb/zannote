import type { LawLabel } from "@/lib/lawNames";

/**
 * A law's title or summary (#384). Translated catalogue names are interface text; a Russian one
 * (Russian interface, or a law an admin added) is content in Russian, so it says so with `lang`.
 */
export function LawName({ n, part, as: Tag = "span", className }: {
  n: LawLabel; part: "title" | "summary"; as?: "span" | "h1" | "h2" | "p"; className?: string;
}) {
  const ru = n.lang === "ru";
  return <Tag className={className} lang={ru ? "ru" : undefined} data-content={ru ? "" : undefined}>{n[part]}</Tag>;
}
