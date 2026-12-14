import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import doc from "./doc.module.css";

// Next adds noindex to every 404 itself
export const metadata: Metadata = { title: "Страница не найдена — ZanNote" };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className={`wrap ${doc.notFound}`}>
        <p className={doc.code}>404</p>
        <h1>Такой страницы нет</h1>
        <p className="muted">Возможно, ссылка устарела или в адресе опечатка.</p>
        <div style={{ display: "flex", gap: 10 }}>
          <Link href="/" className="btn btn-quiet">На главную</Link>
          <Link href="/app" className="btn">Мои блокноты</Link>
        </div>
      </main>
    </>
  );
}
