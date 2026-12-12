import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ZanNote — проверка договоров по закону РК со ссылкой на статью",
  description:
    "Загрузите договор и кодекс с adilet.zan.kz: ZanNote проверит каждый пункт, отметит противоречия закону и покажет норму. Вопросы по документам — тоже со ссылками.",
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
