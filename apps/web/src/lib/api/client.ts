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
export type LibraryItem = components["schemas"]["LibraryItem"];
export type ReviewDetail = components["schemas"]["ReviewDetailOut"];
export type Finding = components["schemas"]["FindingOut"];

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/** Typed client generated from docs/specs/openapi.yaml — never hand-write request types. */
export const api = createClient<paths>({ baseUrl: API_URL, credentials: "include" });

const MESSAGES: Record<string, string> = {
  not_authenticated: "Войдите, чтобы продолжить.",
  notebook_quota_exceeded: "На бесплатном тарифе до 3 блокнотов. Перейдите на Pro, чтобы создать больше.",
  question_quota_exceeded: "Вопросы на этот месяц закончились. Перейдите на Pro или дождитесь 1-го числа.",
  source_already_in_notebook: "Этот документ уже есть в блокноте.",
  rate_limited: "Слишком много вопросов подряд. Подождите минуту.",
  insufficient_role: "У вас доступ только на чтение. Попросите владельца дать права редактора.",
  file_too_large: "Файл больше 20 МБ. Разделите его на части.",
  unsupported_file_type: "Поддерживаются PDF и DOCX.",
  no_extractable_text: "В файле нет текста — возможно, это скан. Загрузите текстовый PDF.",
  no_law_sources: "Библиотека законов ещё загружается. Попробуйте через минуту или добавьте закон сами.",
  source_not_ready: "Документ ещё обрабатывается. Подождите несколько секунд.",
  source_not_found: "Документ не найден в этом блокноте.",
  review_quota_exceeded: "Проверки договоров на этот месяц закончились. Перейдите на Pro или дождитесь 1-го числа.",
};

export function errorText(error: unknown): string {
  const detail = (error as { detail?: unknown } | undefined)?.detail;
  if (typeof detail === "string") return MESSAGES[detail] ?? detail;
  return "Не удалось выполнить запрос. Проверьте соединение и повторите.";
}
