import type { Metadata } from "next";

/** One place for link-preview fields: Next replaces (not merges) a page's `openGraph`. */
export function sharePreview(p: { title: string; description?: string; type?: "website" | "article" }): Pick<Metadata, "openGraph" | "twitter"> {
  const images = [{ url: "/og.jpg", width: 1200, height: 630, alt: "ZanNote: договор с пометками и ссылками на статьи закона" }];
  return {
    openGraph: { type: p.type ?? "website", siteName: "ZanNote", locale: "ru_RU", title: p.title, description: p.description, images },
    twitter: { card: "summary_large_image", title: p.title, description: p.description, images },
  };
}
