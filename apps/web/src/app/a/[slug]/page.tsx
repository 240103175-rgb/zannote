import type { Metadata } from "next";
import { sharePreview } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import type { Answer } from "@/lib/api/client";
import { excerpt } from "@/lib/text";
import { getT } from "@/lib/i18n/server";
import { canonical } from "@/lib/seo";

const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

async function load(slug: string): Promise<Answer | null> {
  const r = await fetch(`${API}/v1/public/answers/${encodeURIComponent(slug)}`, { next: { revalidate: 3600 } });
  return r.ok ? ((await r.json()) as Answer) : null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const a = await load(slug);
  if (!a) return {};
  const { t } = await getT();
  const title = t("pub.metaTitle", { q: a.question });
  const description = a.sentences[0]?.text;
  // shared answers are the growth loop: their link preview shows the question, not the homepage
  return {
    title, description, alternates: canonical(`/a/${encodeURIComponent(slug)}`),
    ...sharePreview({ title: a.question, description, type: "article" }),
  };
}

/** Public, cacheable, indexable answer page: the product's built-in growth loop. */
export default async function PublicAnswer({ params }: { params: Promise<{ slug: string }> }) {
  const a = await load((await params).slug);
  if (!a) notFound();
  const { t } = await getT();
  return (
    <>
      <SiteHeader right={<Link href="/register?utm_source=public_answer" className="btn">{t("pub.cta")}</Link>} />
      <main id="main" className="wrap" style={{ maxWidth: 760, paddingTop: 48, paddingBottom: 64 }}>
        <h1>{a.question}</h1>
        {a.sentences.map((s, i) => (
          <section key={i} style={{ marginBottom: 28 }}>
            <p style={{ fontSize: "var(--t-md)" }}>{s.text}</p>
            {s.citations.map((c) => (
              <blockquote key={c.chunk_id} style={{ margin: 0, borderLeft: "3px solid var(--seal)", paddingLeft: 16 }}>
                <p className="muted" style={{ margin: 0, fontSize: "var(--t-sm)" }}>{c.source_title}, {c.path.replaceAll(" > ", ", ")}</p>
                <p className="law" style={{ margin: "4px 0 0" }}>{excerpt(c.snippet)}</p>
              </blockquote>
            ))}
          </section>
        ))}
        <p className="disclaimer">{t("pub.disclaimer")}</p>
      </main>
    </>
  );
}
