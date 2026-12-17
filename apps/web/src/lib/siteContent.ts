/** Landing texts the admin can edit (#265). The defaults live here; the API stores only edits. */

export const LANDING_DEFAULTS = {
  announcement: "",
  hero_title: "Проверьте договор по законодательству РК.",
  hero_accent: "Как дотошный юрист — только за минуту.",
  hero_lede:
    "ZanNote — личное юридическое рабочее пространство: проверка договоров, поиск по законам РК, блокноты для исследований и помощник, который отвечает со ссылкой на статью. Он помогает найти риски, но не гарантирует, что найдено всё, и не заменяет юриста.",
  cta_label: "Проверить свой договор",
  cta_note: "Бесплатно, 3 проверки в месяц. Карта не нужна.",
  how_title: "Как это работает",
  step1_title: "Положите на стол закон и договор",
  step1_text: "Добавьте закон из встроенной библиотеки и ваш договор в PDF или DOCX. Всё лежит в одном блокноте.",
  step2_title: "Нажмите «Проверить договор»",
  step2_text: "ZanNote разберёт договор на пункты и для каждого найдёт нормы в добавленных законах.",
  step3_title: "Прочитайте пометки",
  step3_text: "Что нарушает закон, что в порядке, где нормы нет. У каждого вывода — пункт статьи, один клик.",
  trust_quote: "«Если нормы нет — так и напишем. Мы не выдумываем статьи.»",
  versus_title: "Общий вопрос или ваш договор",
  versus_adilet:
    "Бесплатно отвечает на общие вопросы о законе. Если нужно просто узнать правило — начните с него.",
  versus_us:
    "Работает с вашими документами: проверяет договор пункт за пунктом, хранит законы и договоры команды в общих блокнотах и отвечает на вопросы по ним со ссылками. Данные хранятся в Казахстане.",
} as const;

export type LandingKey = keyof typeof LANDING_DEFAULTS;
export type Landing = Record<LandingKey, string>;

/** Form labels and limits for the admin page (limits mirror the API's LANDING_FIELDS). */
export const LANDING_FORM: { key: LandingKey; label: string; max: number; long?: boolean }[] = [
  { key: "announcement", label: "Объявление над главным экраном (пусто — не показывать)", max: 300 },
  { key: "hero_title", label: "Заголовок", max: 200 },
  { key: "hero_accent", label: "Вторая строка заголовка (курсив)", max: 200 },
  { key: "hero_lede", label: "Описание под заголовком", max: 600, long: true },
  { key: "cta_label", label: "Текст главной кнопки", max: 60 },
  { key: "cta_note", label: "Подпись рядом с кнопкой", max: 200 },
  { key: "how_title", label: "«Как это работает»: заголовок", max: 120 },
  { key: "step1_title", label: "Шаг 1: заголовок", max: 120 },
  { key: "step1_text", label: "Шаг 1: текст", max: 400, long: true },
  { key: "step2_title", label: "Шаг 2: заголовок", max: 120 },
  { key: "step2_text", label: "Шаг 2: текст", max: 400, long: true },
  { key: "step3_title", label: "Шаг 3: заголовок", max: 120 },
  { key: "step3_text", label: "Шаг 3: текст", max: 400, long: true },
  { key: "trust_quote", label: "Цитата о доверии", max: 300 },
  { key: "versus_title", label: "Сравнение: заголовок", max: 120 },
  { key: "versus_adilet", label: "Сравнение: про чат-бот adilet", max: 500, long: true },
  { key: "versus_us", label: "Сравнение: про ZanNote", max: 600, long: true },
];

export function mergeLanding(saved: Partial<Record<string, string>> | null | undefined): Landing {
  const out: Landing = { ...LANDING_DEFAULTS };
  for (const k of Object.keys(LANDING_DEFAULTS) as LandingKey[]) {
    const v = saved?.[k];
    if (typeof v === "string" && v.trim()) out[k] = v;
  }
  return out;
}

const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/**
 * Server-side: the landing texts, refreshed every minute; the defaults if the API is down.
 * The admin edits Russian texts (#265); in kk/en the translated defaults are shown (#323),
 * only the announcement is shared by all languages.
 */
export async function loadLanding(lang: "ru" | "kk" | "en" = "ru", tr?: (key: `ld.${Exclude<LandingKey, "announcement">}`) => string): Promise<Landing> {
  const ru = await loadSaved();
  if (lang === "ru" || !tr) return ru;
  const out = { ...ru };
  for (const k of Object.keys(LANDING_DEFAULTS) as LandingKey[]) if (k !== "announcement") out[k] = tr(`ld.${k}` as `ld.${Exclude<LandingKey, "announcement">}`);
  return out;
}

async function loadSaved(): Promise<Landing> {
  try {
    const r = await fetch(`${API}/v1/site/content`, { next: { revalidate: 60 } });
    if (!r.ok) return mergeLanding(null);
    const body = (await r.json()) as { landing?: Record<string, string> };
    return mergeLanding(body.landing);
  } catch {
    return mergeLanding(null);
  }
}
