import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import doc from "./doc.module.css";
import { getT } from "@/lib/i18n/server";

// Next adds noindex to every 404 itself
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("nf.meta") };
}

export default async function NotFound() {
  const { t } = await getT();
  return (
    <>
      <SiteHeader />
      <main id="main" className={`wrap ${doc.notFound}`}>
        <p className={doc.code}>404</p>
        <h1>{t("nf.title")}</h1>
        <p className="muted">{t("nf.text")}</p>
        <div style={{ display: "flex", gap: 10 }}>
          <Link href="/" className="btn btn-quiet">{t("nf.home")}</Link>
          <Link href="/app" className="btn">{t("nav.myNotebooks")}</Link>
        </div>
      </main>
    </>
  );
}
