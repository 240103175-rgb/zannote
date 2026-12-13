import type { Metadata, Viewport } from "next";
// self-hosted fonts (no third-party requests; both cover Kazakh: ә ғ қ ң ө ұ ү һ і)
import "@fontsource-variable/onest";
import "@fontsource-variable/literata/standard.css";
import "@fontsource-variable/literata/standard-italic.css";
import "@fontsource-variable/caveat"; // the red pen
import "./globals.css";
import { THEME_BOOT_SCRIPT } from "@/lib/themeBoot";
import { Toaster } from "@/components/Toaster";

export const metadata: Metadata = {
  title: "ZanNote — проверка договоров по закону РК со ссылкой на статью",
  description:
    "Загрузите договор и кодекс с adilet.zan.kz: ZanNote проверит каждый пункт, отметит противоречия закону и покажет норму. Вопросы по документам — тоже со ссылками.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
};

export const viewport: Viewport = { themeColor: "#16302A" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        {/* set the saved theme before first paint (no white flash in dark mode) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
