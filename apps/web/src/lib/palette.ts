/** The command palette (#275): actions, the user's own data and laws, in one keyboard list. */
import { shortLaw, snippetParts } from "./law";

export type Group = "Действия" | "Блокноты" | "Документы" | "Вопросы" | "Проверки договоров" | "Законы" | "Недавние поиски";

export type Item = {
  id: string;
  group: Group;
  title: string;
  hint?: string;
  href?: string;
  /** a recent search: picking it fills the input instead of navigating */
  fill?: string;
};

export type Hit = {
  kind: "notebook" | "source" | "question" | "review";
  id: string;
  notebook_id: string;
  notebook_title: string;
  title: string;
  answer_id?: string | null;
};

export type LawHit = { slug: string; law_title: string; ord: number; path: string; snippet: string };

type Who = { signedIn: boolean; isAdmin: boolean };

const ACTIONS: (Item & { when: (w: Who) => boolean; words: string })[] = [
  { id: "a-notebooks", group: "Действия", title: "Мои блокноты", hint: "Создать блокнот или открыть", href: "/app", words: "блокнот новый создать мои notebook new create менің жасау", when: (w) => w.signedIn },
  { id: "a-library", group: "Действия", title: "Библиотека законов", hint: "Кодексы РК по статьям", href: "/library", words: "закон кодекс статья библиотека law code article library заң бап кітапхана", when: () => true },
  { id: "a-saved", group: "Действия", title: "Сохранённые статьи", hint: "Статьи законов с вашими заметками", href: "/library/saved", words: "сохранённые сохраненные избранное закладки заметки статьи saved bookmarks notes сақталған", when: (w) => w.signedIn },
  { id: "a-account", group: "Действия", title: "Аккаунт и настройки", hint: "Профиль, пароль, тариф, Telegram", href: "/app/account", words: "аккаунт профиль пароль настройки тема telegram account profile password settings құпиясөз баптаулар", when: (w) => w.signedIn },
  { id: "a-pricing", group: "Действия", title: "Тарифы", hint: "Free, Pro, Команда", href: "/pricing", words: "тариф цена оплата pro pricing price plan баға төлем", when: () => true },
  { id: "a-login", group: "Действия", title: "Войти", href: "/login", words: "войти вход логин sign in login кіру", when: (w) => !w.signedIn },
  { id: "a-register", group: "Действия", title: "Регистрация", hint: "Бесплатно, без карты", href: "/register", words: "регистрация аккаунт создать sign up register тіркелу", when: (w) => !w.signedIn },
];

/** Actions for this visitor whose name or keywords contain the query (all of them when it is empty). */
export function actions(q: string, who: Who): Item[] {
  const needle = q.trim().toLowerCase();
  return ACTIONS.filter((a) => a.when(who) && (!needle || `${a.title} ${a.words}`.toLowerCase().includes(needle)))
    .map(({ id, group, title, hint, href }) => ({ id, group, title, hint, href }));
}

const GROUP: Record<Hit["kind"], Group> = {
  notebook: "Блокноты", source: "Документы", question: "Вопросы", review: "Проверки договоров",
};

/** Where a result opens: a question scrolls the notebook to its answer, a review opens itself. */
export function hrefFor(h: Hit): string {
  const nb = `/app/n/${h.notebook_id}`;
  if (h.kind === "review") return `${nb}?tab=review&review=${h.id}`;
  if (h.kind === "question" && h.answer_id) return `${nb}?answer=${h.answer_id}`;
  return nb;
}

export function hitItems(hits: Hit[], inNotebook = (title: string) => `в блокноте «${title}»`): Item[] {
  return hits.map((h) => ({
    id: `${h.kind}-${h.id}`,
    group: GROUP[h.kind],
    title: h.title,
    hint: h.kind === "notebook" ? undefined : inNotebook(h.notebook_title),
    href: hrefFor(h),
  }));
}

export function lawItems(hits: LawHit[], limit = 5): Item[] {
  return hits.slice(0, limit).map((h) => ({
    id: `law-${h.slug}-${h.ord}`,
    group: "Законы",
    title: `${shortLaw(h.law_title)}, ${h.path.split(" > ").filter((p) => /^Статья|бап$/.test(p)).at(-1) ?? h.path.split(" > ").at(-1)}`,
    hint: snippetParts(h.snippet).map((p) => p.text).join("").slice(0, 120),
    href: `/library/${h.slug}?article=${h.ord}`,
  }));
}

const ORDER: Group[] = ["Недавние поиски", "Действия", "Блокноты", "Документы", "Вопросы", "Проверки договоров", "Законы"];

/** Items in display order, grouped; the flat order is the keyboard order. */
export function grouped(items: Item[]): { group: Group; items: Item[] }[] {
  return ORDER.map((group) => ({ group, items: items.filter((i) => i.group === group) })).filter((g) => g.items.length > 0);
}

/** Split `text` around case-insensitive matches of `q`, for highlighting. */
export function matchParts(text: string, q: string): { text: string; hit: boolean }[] {
  const needle = q.trim();
  if (needle.length < 2) return [{ text, hit: false }];
  const re = new RegExp(`(${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
  return text.split(re).filter(Boolean).map((t) => ({ text: t, hit: t.toLowerCase() === needle.toLowerCase() }));
}

/* recent searches: kept on this device only, a handful, newest first */
export const RECENT_KEY = "zn-recent-searches";
const RECENT_MAX = 6;

export function pushRecent(list: string[], q: string): string[] {
  const t = q.trim();
  if (t.length < 2) return list;
  return [t, ...list.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, RECENT_MAX);
}

export function recentItems(list: string[]): Item[] {
  return list.map((q) => ({ id: `recent-${q}`, group: "Недавние поиски", title: q, fill: q }));
}
