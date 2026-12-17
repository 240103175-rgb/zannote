/**
 * Names of the built-in laws in the interface language (#384). Pure; unit-tested.
 *
 * The law texts stay Russian (the library stores the official Russian text), but the catalogue
 * titles and summaries are ZanNote's own words, so they follow the interface. Kazakh titles are
 * the official ones on adilet.zan.kz; English ones follow adilet's (unofficial) translations.
 * A law an admin added has no translation here and keeps its Russian title.
 */
import type { Lang } from "./i18n/core";

type Names = { title: string; summary: string };
const NAMES: Record<string, { kk: Names; en: Names }> = {
  "labor-code": {
    kk: { title: "Қазақстан Республикасының Еңбек кодексі", summary: "Жұмысқа қабылдау және жұмыстан шығару, демалыс, жалақы, жұмыс уақыты, еңбекке уақытша жарамсыздық." },
    en: { title: "Labour Code of the Republic of Kazakhstan", summary: "Hiring and dismissal, leave, pay, working hours, sick leave." },
  },
  "civil-code-general": {
    kk: { title: "Қазақстан Республикасының Азаматтық кодексі (Жалпы бөлім)", summary: "Мәмілелер, шарттар, талап қоюдың ескіру мерзімі, меншік, міндеттемелер." },
    en: { title: "Civil Code of the Republic of Kazakhstan (General Part)", summary: "Transactions, contracts, limitation periods, property, obligations." },
  },
  "civil-code-special": {
    kk: { title: "Қазақстан Республикасының Азаматтық кодексі (Ерекше бөлім)", summary: "Сатып алу-сату, жалдау, мердігерлік, қарыз, мұрагерлік." },
    en: { title: "Civil Code of the Republic of Kazakhstan (Special Part)", summary: "Sale, lease, work contracts, loans, inheritance." },
  },
  "administrative-code": {
    kk: { title: "Әкімшілік құқық бұзушылық туралы Қазақстан Республикасының Кодексі", summary: "Айыппұлдар, әкімшілік жауаптылық, жол жүрісі қағидалары, шағымдану тәртібі." },
    en: { title: "Code of the Republic of Kazakhstan on Administrative Infractions", summary: "Fines, administrative liability, traffic rules, how to appeal." },
  },
  "consumer-protection": {
    kk: { title: "«Тұтынушылардың құқықтарын қорғау туралы» Заң", summary: "Тауарды қайтару және айырбастау, кепілдік, сапасыз қызметтер, кінәрат-талаптар." },
    en: { title: "Law «On Protection of Consumer Rights»", summary: "Returns and exchanges, warranties, poor-quality services, claims." },
  },
  "marriage-family-code": {
    kk: { title: "«Неке (ерлі-зайыптылық) және отбасы туралы» Кодекс", summary: "Неке және ажырасу, алимент, мүлікті бөлу, балалардың құқықтары." },
    en: { title: "Code «On Marriage (Matrimony) and Family»", summary: "Marriage and divorce, alimony, division of property, children's rights." },
  },
};

export type LawLabel = { title: string; summary: string; lang: Lang };

/** Title and summary in the interface language, or the Russian ones with `lang: "ru"`. */
export function lawLabel(law: { slug: string; title: string; summary?: string | null }, lang: Lang): LawLabel {
  const own = lang === "ru" ? undefined : NAMES[law.slug]?.[lang];
  return own ? { ...own, lang } : { title: law.title, summary: law.summary ?? "", lang: "ru" };
}

const ADILET_RU = /^https:\/\/(?:www\.)?adilet\.zan\.kz\/rus\/docs\/([A-Za-z0-9_]+)$/;

/**
 * The same act in the interface language on adilet: the official Kazakh text (every act has
 * one) or the unofficial English translation (known for the catalogue laws only).
 */
export function adiletVersion(url: string, slug: string, lang: Lang): { href: string; official: boolean } | null {
  const id = ADILET_RU.exec(url)?.[1];
  if (!id || lang === "ru") return null;
  if (lang === "kk") return { href: `https://adilet.zan.kz/kaz/docs/${id}`, official: true };
  return slug in NAMES ? { href: `https://adilet.zan.kz/eng/docs/${id}`, official: false } : null;
}

/** The parser names the text before the first article «Преамбула»: show that in the interface language. */
export function localPath(path: string, preamble: string): string {
  return path === "Преамбула" || path.startsWith("Преамбула > ") ? preamble + path.slice("Преамбула".length) : path;
}
