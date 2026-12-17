import { isLang, translate, type Key, type Lang } from "../i18n/core";
import { MESSAGES } from "../i18n/messages";
import createClient from "openapi-fetch";
import type { components, paths } from "./schema";
import { fmtDate, fmtNumber } from "../i18n/format";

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

/** The page's language (#323): set on <html lang> by the root layout and by the switcher. */
function pageLang(): Lang {
  const l = typeof document === "undefined" ? "ru" : document.documentElement.lang;
  return isLang(l) ? l : "ru";
}

/** Text for an API error code in the page's language; unknown codes are shown as they are. */
function message(code: string, lang: Lang = pageLang()): string | undefined {
  const key = `e.${code}`;
  return key in MESSAGES ? translate(lang, key as Key) : undefined;
}

/** Pydantic 422: [{loc: ["body","password"], type: "string_too_short", ...}] -> human text. */
function validationText(detail: unknown[], lang: Lang): string {
  const first = detail[0] as { loc?: unknown[]; type?: string; msg?: string } | undefined;
  // a model check names its own code ("Value error, published_before_adopted")
  const code = String(first?.msg ?? "").replace(/^Value error, /, "");
  if (`e.${code}` in MESSAGES) return translate(lang, `e.${code}` as Key);
  const field = String(first?.loc?.[first.loc.length - 1] ?? "");
  const key = field === "new_password" ? "password" : field;
  return translate(lang, (`v.${key}` in MESSAGES ? `v.${key}` : "v.other") as Key);
}

export function errorText(error: unknown): string {
  const lang = pageLang();
  const { detail, trace_id } = (error ?? {}) as { detail?: unknown; trace_id?: unknown };
  // the short trace id lets support find the exact request in the logs
  if (detail === "internal_error" && typeof trace_id === "string") {
    return `${message("internal_error", lang)} ${translate(lang, "e.code", { code: trace_id.slice(0, 8) })}`;
  }
  if (typeof detail === "string") return message(detail, lang) ?? detail;
  if (Array.isArray(detail) && detail.length > 0) return validationText(detail, lang);
  // only network_error talks about the connection: an unknown answer is not a connection problem (#317)
  return message("request_failed", lang) ?? "";
}

export const PLAN_RU: Record<string, string> = { free: "Бесплатный", pro: "Pro", team: "Команда" };

export function formatKzt(n: number): string {
  return `${fmtNumber("ru-RU", n)} ₸`;
}

export function formatDate(iso: string | null | undefined, tag = "ru-RU"): string {
  if (!iso) return "—";
  // "13 декабря 2026 г." -> "13 декабря 2026" (sentences add their own full stop)
  return fmtDate(tag, iso, { day: "numeric", month: "long", year: "numeric" }).replace(/\s*(г\.|ж\.)$/, "");
}

/** Only same-site relative paths — never `//evil.com` or `https://…` (open redirect guard). */
export function safeNext(raw: string | null | undefined, fallback = "/app"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  return raw;
}
