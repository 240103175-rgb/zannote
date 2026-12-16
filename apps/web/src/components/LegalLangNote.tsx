import { getT } from "@/lib/i18n/server";

/** Terms and privacy are kept in Russian (the binding text); kk/en readers are told so up front (#323). */
export async function LegalLangNote() {
  const { t, lang } = await getT();
  if (lang === "ru") return null;
  return <p role="note" lang={lang} data-testid="legal-ru-only" style={{ padding: "12px 16px", border: "1px solid var(--line)", borderRadius: 12 }}>{t("legal.ruOnly")}</p>;
}
