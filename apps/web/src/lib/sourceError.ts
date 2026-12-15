/** Source errors are stable codes from the API; say what happened and what to do. */
export function sourceError(code: string): string {
  if (code === "empty_document") return "В документе не нашлось текста. Если это скан — загрузите версию с текстовым слоем или вставьте текст.";
  if (code === "document_too_large") return "Документ слишком большой. Разбейте его на части.";
  if (code === "unsupported_url" || code === "private_address") return "Эту ссылку нельзя загрузить. Нужна ссылка на документ с adilet.zan.kz.";
  if (code === "fetch_http_404") return "Документ по ссылке не найден. Проверьте адрес.";
  if (code.startsWith("llm_http_")) return "Сервис распознавания текста сейчас недоступен — это проблема на нашей стороне, не в вашем документе. Попробуйте добавить его позже.";
  if (code.startsWith("fetch_")) return "Сайт с документом не ответил. Попробуйте позже или вставьте текст.";
  return "Не удалось обработать документ. Попробуйте ещё раз или вставьте текст.";
}
