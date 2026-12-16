import { makeT, type Key, type T } from "./i18n/core";

/** Source errors are stable codes from the API; say what happened and what to do. */
export function sourceErrorKey(code: string): Key {
  if (code === "empty_document") return "srcErr.empty";
  if (code === "document_too_large") return "srcErr.large";
  if (code === "unsupported_url" || code === "private_address") return "srcErr.url";
  if (code === "fetch_http_404") return "srcErr.404";
  if (code.startsWith("llm_http_")) return "srcErr.llm";
  if (code.startsWith("fetch_")) return "srcErr.fetch";
  return "srcErr.other";
}

const RU = makeT("ru");

export function sourceError(code: string, t: T = RU): string {
  return t(sourceErrorKey(code));
}
