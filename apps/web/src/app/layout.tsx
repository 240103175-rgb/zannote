import type { Metadata, Viewport } from "next";
// self-hosted fonts (no third-party requests; both cover Kazakh: ә ғ қ ң ө ұ ү һ і)
import "@fontsource-variable/onest";
// Literata: the wght-only build. The "standard" one adds an optical-size axis and doubles every
// file (~430 KB -> ~210 KB on the landing page); headings get their weight from wght alone.
import "@fontsource-variable/literata/wght.css";
import "@fontsource-variable/literata/wght-italic.css";
import "@fontsource-variable/caveat"; // the red pen
import "./globals.css";
import { THEME_BOOT_SCRIPT } from "@/lib/themeBoot";
import { Toaster } from "@/components/Toaster";
import { NavProgress } from "@/components/NavProgress";
import { CommandPalette } from "@/components/CommandPalette";
import { VisitPing } from "@/components/VisitPing";
import { sharePreview } from "@/lib/seo";
import { I18nProvider } from "@/lib/i18n/client";
import { getLang } from "@/lib/i18n/server";

const TITLE = "ZanNote — проверка договоров по закону РК со ссылкой на статью";
const DESCRIPTION =
  "Загрузите договор и кодекс с adilet.zan.kz: ZanNote проверит каждый пункт, отметит противоречия закону и покажет норму. Вопросы по документам — тоже со ссылками.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  applicationName: "ZanNote",
  // link previews in Telegram / WhatsApp / Instagram
  ...sharePreview({ title: TITLE, description: DESCRIPTION }),
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { themeColor: "#16302A" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} suppressHydrationWarning>
      <head>
        {/* set the saved theme before first paint (no white flash in dark mode) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        <I18nProvider initial={lang}>
          <NavProgress />
          {children}
          <CommandPalette />
          <Toaster />
          <VisitPing />
        </I18nProvider>
      </body>
    </html>
  );
}
