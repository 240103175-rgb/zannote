import { cookies } from "next/headers";
import { LANG_COOKIE, makeT, makeTN, pickLang, type Lang, type T, type TN } from "./core";

/** Server components: the visitor's chosen language (cookie), Russian until they choose. */
export async function getLang(): Promise<Lang> {
  return pickLang((await cookies()).get(LANG_COOKIE)?.value);
}

export async function getT(): Promise<{ t: T; tn: TN; lang: Lang }> {
  const lang = await getLang();
  return { t: makeT(lang), tn: makeTN(lang), lang };
}
