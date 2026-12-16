import createClient from "openapi-fetch";
import type { components, paths } from "./schema";

export type Notebook = components["schemas"]["NotebookOut"];
export type Source = components["schemas"]["SourceOut"];
export type Answer = components["schemas"]["AnswerOut"];
export type Citation = components["schemas"]["CitationOut"];
export type Chunk = components["schemas"]["ChunkOut"];
export type User = components["schemas"]["UserOut"];
export type Usage = components["schemas"]["UsageOut"];
export type Review = components["schemas"]["ReviewOut"];
export type ReviewDetail = components["schemas"]["ReviewDetailOut"];
export type Finding = components["schemas"]["FindingOut"];
export type Dashboard = components["schemas"]["DashboardOut"];
export type AttentionItem = components["schemas"]["AttentionOut"];
export type ActivityItem = components["schemas"]["ActivityOut"];
export type SavedArticle = components["schemas"]["SavedArticleOut"];
export type Subscription = components["schemas"]["SubscriptionOut"];
export type Payment = components["schemas"]["PaymentOut"];
export type PlanInfo = components["schemas"]["PlanOut"];
export type ShareLink = components["schemas"]["ShareLinkOut"];
export type Member = components["schemas"]["MemberOut"];
export type Providers = components["schemas"]["AuthProvidersOut"];

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/** Answers and uploads may take a minute (model, big files); everything else is quick. */
const SLOW = /\/(questions|reviews|sources\/(file|url))$/;
export const TIMEOUT_MS = 20_000;
const SLOW_TIMEOUT_MS = 120_000;

function failure(detail: "network_error" | "timeout"): Response {
  return new Response(JSON.stringify({ detail }), { status: 503, headers: { "Content-Type": "application/json" } });
}

/** A non-JSON error (a proxy or WAF page, #317) gets a stable code by HTTP status. */
const BY_STATUS: Record<number, string> = {
  401: "not_authenticated", 403: "forbidden", 404: "not_found", 413: "file_too_large", 429: "rate_limited",
};

export function normalizeError(res: Response): Response {
  if (res.ok || (res.headers.get("content-type") ?? "").includes("json")) return res;
  const detail = BY_STATUS[res.status] ?? (res.status >= 500 ? "server_unavailable" : "request_failed");
  return new Response(JSON.stringify({ detail }), { status: res.status, headers: { "Content-Type": "application/json" } });
}

/**
 * A request never hangs and never throws: no connection or no answer in time becomes an ordinary
 * API error ({detail: "network_error" | "timeout"}), so every form stops its spinner and says why.
 */
export async function resilientFetch(request: Request, fetcher: typeof fetch = fetch): Promise<Response> {
  const path = new URL(request.url, "http://x").pathname;
  const ms = request.method === "POST" && SLOW.test(path) ? SLOW_TIMEOUT_MS : TIMEOUT_MS;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return normalizeError(await fetcher(new Request(request, { signal: ctrl.signal })));
  } catch {
    return failure(ctrl.signal.aborted ? "timeout" : "network_error");
  } finally {
    clearTimeout(timer);
  }
}

/** Typed client generated from docs/specs/openapi.yaml — never hand-write request types. */
export const api = createClient<paths>({
  baseUrl: API_URL, credentials: "include", fetch: (r: Request) => resilientFetch(r),
});

const MESSAGES: Record<string, string> = {
  not_authenticated: "Войдите, чтобы продолжить.",
  notebook_quota_exceeded: "Лимит блокнотов на вашем тарифе исчерпан. Перейдите на тариф выше, чтобы создать больше.",
  admin_only: "Этот раздел только для администратора.",
  admin_reauth_required: "Вход в админку истёк или не выполнен. Откройте /admin/login и войдите снова.",
  law_already_in_library: "Этот закон уже есть в библиотеке.",
  question_quota_exceeded: "Вопросы на этот месяц закончились. Перейдите на Pro или дождитесь 1-го числа.",
  source_already_in_notebook: "Этот документ уже есть в блокноте.",
  not_an_adilet_url: "Ссылка должна вести на adilet.zan.kz.",
  rate_limited: "Слишком много попыток подряд. Подождите минуту и повторите.",
  insufficient_role: "У вас доступ только на чтение. Попросите владельца дать права редактора.",
  file_too_large: "Файл больше 20 МБ. Разделите его на части.",
  unsupported_file_type: "Поддерживаются PDF и DOCX.",
  no_extractable_text: "В файле нет текста — возможно, это скан. Загрузите текстовый PDF.",
  no_law_sources: "Добавьте в блокнот закон (например, Трудовой кодекс), с которым сравнивать договор.",
  source_not_ready: "Документ ещё обрабатывается. Подождите несколько секунд.",
  source_not_found: "Документ не найден в этом блокноте.",
  review_quota_exceeded: "Проверки договоров на этот месяц закончились. Перейдите на Pro или дождитесь 1-го числа.",
  email_taken: "Аккаунт с такой почтой уже есть. Войдите или используйте другую почту.",
  invalid_credentials: "Неверная почта или пароль.",
  wrong_current_password: "Текущий пароль введён неверно.",
  confirm_email_mismatch: "Почта не совпадает с почтой аккаунта.",
  no_active_subscription: "У вас нет активной платной подписки.",
  owner_cannot_leave: "Владелец не может выйти из своего блокнота — его можно только удалить.",
  share_link_not_found: "Ссылка-приглашение недействительна или отозвана.",
  notebook_not_found: "Блокнот не найден или у вас нет к нему доступа.",
  member_not_found: "Участник не найден.",
  google_not_configured: "Вход через Google на этом сервере не настроен. Войдите по почте и паролю.",
  account_deleted: "Этот аккаунт удалён.",
  bad_oauth_state: "Сессия входа устарела. Попробуйте ещё раз.",
  polar_unavailable: "Платёжная система временно недоступна. Попробуйте через минуту.",
  payments_not_configured: "Оплата картой пока не подключена. Тариф не изменился, деньги не списаны.",
  polar_rejected: "Платёжная система отклонила запрос. Мы уже видим ошибку — попробуйте позже.",
  gemini_generate_unavailable: "ИИ-модель сейчас перегружена. Попробуйте через минуту.",
  gemini_embed_unavailable: "ИИ-модель сейчас перегружена. Попробуйте через минуту.",
  adilet_unavailable: "Сайт adilet.zan.kz сейчас не отвечает. Попробуйте позже или вставьте текст закона вручную.",
  network_error: "Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.",
  timeout: "Сервер не ответил вовремя. Попробуйте ещё раз через минуту.",
  internal_error: "Ошибка на сервере. Мы уже видим её в логах — попробуйте ещё раз.",
  forbidden: "Сервер отклонил это действие. Данные не изменились — попробуйте ещё раз или напишите в поддержку.",
  not_found: "Это уже удалено или не существует. Обновите страницу.",
  server_unavailable: "Сервис временно недоступен. Ваши данные сохранены — попробуйте через минуту.",
  request_failed: "Не удалось выполнить действие. Данные не изменились — попробуйте ещё раз.",
};

/** Pydantic 422: [{loc: ["body","password"], type: "string_too_short", ...}] -> human text. */
function validationText(detail: unknown[]): string {
  const first = detail[0] as { loc?: unknown[]; type?: string } | undefined;
  const field = String(first?.loc?.[first.loc.length - 1] ?? "");
  if (field === "password" || field === "new_password") return "Пароль должен быть не короче 8 символов.";
  if (field === "email") return "Проверьте адрес почты.";
  if (field === "display_name") return "Укажите имя.";
  if (field === "title") return "Название должно быть от 1 до 200 символов.";
  if (field === "card_last4") return "Проверьте номер карты.";
  return "Проверьте заполненные поля.";
}

export function errorText(error: unknown): string {
  const { detail, trace_id } = (error ?? {}) as { detail?: unknown; trace_id?: unknown };
  // the short trace id lets support find the exact request in the logs
  if (detail === "internal_error" && typeof trace_id === "string") return `${MESSAGES.internal_error} Код: ${trace_id.slice(0, 8)}.`;
  if (typeof detail === "string") return MESSAGES[detail] ?? detail;
  if (Array.isArray(detail) && detail.length > 0) return validationText(detail);
  // only network_error talks about the connection: an unknown answer is not a connection problem (#317)
  return MESSAGES.request_failed ?? "";
}

export const PLAN_RU: Record<string, string> = { free: "Бесплатный", pro: "Pro", team: "Команда" };

export function formatKzt(n: number): string {
  return `${n.toLocaleString("ru-RU").replace(/\u00a0/g, " ")} ₸`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  // "13 декабря 2026 г." -> "13 декабря 2026" (sentences add their own full stop)
  return new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }).replace(/\s*г\.$/, "");
}

/** Only same-site relative paths — never `//evil.com` or `https://…` (open redirect guard). */
export function safeNext(raw: string | null | undefined, fallback = "/app"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  return raw;
}
