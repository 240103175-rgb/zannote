import type { MetadataRoute } from "next";

/** "Add to Home Screen": name, icons and colours for the installed app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ZanNote — личное юридическое рабочее пространство",
    short_name: "ZanNote",
    description: "Проверка договоров, законы РК, блокноты и ответы со ссылкой на статью.",
    lang: "ru",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#f3f6f9",
    theme_color: "#16302a",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
