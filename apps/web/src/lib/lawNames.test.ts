import { describe, expect, it } from "vitest";
import { adiletVersion, lawLabel, localPath } from "./lawNames";

const labor = { slug: "labor-code", title: "Трудовой кодекс РК", summary: "Приём и увольнение…" };

describe("law names and versions (#384)", () => {
  it("catalogue laws get their kk / en title and summary; Russian stays as the API gives it", () => {
    expect(lawLabel(labor, "ru")).toEqual({ title: "Трудовой кодекс РК", summary: "Приём и увольнение…", lang: "ru" });
    const kk = lawLabel(labor, "kk");
    expect(kk.lang).toBe("kk");
    expect(kk.title).toBe("Қазақстан Республикасының Еңбек кодексі");
    const en = lawLabel(labor, "en");
    expect(en).toMatchObject({ lang: "en", title: "Labour Code of the Republic of Kazakhstan" });
    expect(en.summary).not.toMatch(/[А-Яа-яЁё]/);
  });

  it("every catalogue law is translated into both languages, without Cyrillic in English", () => {
    for (const slug of ["labor-code", "civil-code-general", "civil-code-special", "administrative-code", "consumer-protection", "marriage-family-code"]) {
      for (const lang of ["kk", "en"] as const) {
        const l = lawLabel({ slug, title: "x", summary: "y" }, lang);
        expect(l.lang, `${slug} ${lang}`).toBe(lang);
        expect(l.title.length && l.summary.length).toBeTruthy();
        if (lang === "en") expect(`${l.title} ${l.summary}`).not.toMatch(/[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]/);
      }
    }
  });

  it("a law added by an admin keeps its Russian title, marked as Russian", () => {
    expect(lawLabel({ slug: "custom-1", title: "Закон о чём-то", summary: "" }, "en")).toEqual({ title: "Закон о чём-то", summary: "", lang: "ru" });
  });

  it("links the official Kazakh text and the unofficial English translation on adilet", () => {
    const url = "https://adilet.zan.kz/rus/docs/K1500000414";
    expect(adiletVersion(url, "labor-code", "ru")).toBeNull();
    expect(adiletVersion(url, "labor-code", "kk")).toEqual({ href: "https://adilet.zan.kz/kaz/docs/K1500000414", official: true });
    expect(adiletVersion(url, "labor-code", "en")).toEqual({ href: "https://adilet.zan.kz/eng/docs/K1500000414", official: false });
    // an admin's adilet law: the Kazakh text exists for every act; an English translation is not known
    expect(adiletVersion("https://adilet.zan.kz/rus/docs/Z000", "custom-1", "kk")).toMatchObject({ href: "https://adilet.zan.kz/kaz/docs/Z000" });
    expect(adiletVersion("https://adilet.zan.kz/rus/docs/Z000", "custom-1", "en")).toBeNull();
    // not adilet, or a lookalike host: no link
    expect(adiletVersion("https://example.com/rus/docs/K1", "labor-code", "kk")).toBeNull();
    expect(adiletVersion("https://adilet.zan.kz.evil.io/rus/docs/K1", "labor-code", "kk")).toBeNull();
    expect(adiletVersion("", "labor-code", "kk")).toBeNull();
  });

  it("the parser's «Преамбула» is shown in the interface language", () => {
    expect(localPath("Преамбула", "Preamble")).toBe("Preamble");
    expect(localPath("Преамбула > п. 1", "Кіріспе")).toBe("Кіріспе > п. 1");
    expect(localPath("Глава 1 > Статья 2", "Preamble")).toBe("Глава 1 > Статья 2");
  });
});
