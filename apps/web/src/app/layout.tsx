import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ZanNote — ответы по законам РК со ссылкой на статью",
  description:
    "Загрузите кодексы с adilet.zan.kz и свои договоры, задайте вопрос на русском или казахском и получите ответ, где каждая фраза ведёт к статье.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Golos+Text:wght@400;500;600&family=PT+Serif:wght@400;700&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
