import { describe, expect, it } from "vitest";
import { canonical, jsonLd, lawJsonLd, organizationJsonLd, sitemapEntries } from "./seo";

const SITE = "https://zannote.kz";

describe("seo (#369)", () => {
  it("canonical drops query strings and keeps the path", () => {
    expect(canonical("/library/labor-code?article=5&from=/library?q=x")).toEqual({ canonical: "/library/labor-code" });
    expect(canonical("/")).toEqual({ canonical: "/" });
  });

  it("the sitemap lists static pages and only the ready laws", () => {
    const urls = sitemapEntries(SITE, [
      { slug: "labor-code", ready: true, synced_at: "2026-12-10T00:00:00Z" },
      { slug: "civil code", ready: true },
      { slug: "draft", ready: false },
    ]).map((e) => e.url);
    expect(urls).toContain(`${SITE}/`);
    expect(urls).toContain(`${SITE}/library/labor-code`);
    expect(urls).toContain(`${SITE}/library/civil%20code`);
    expect(urls.some((u) => u.endsWith("/library/draft"))).toBe(false);
  });

  it("a law becomes schema.org Legislation with its status and official source", () => {
    const ld = lawJsonLd(SITE, {
      slug: "labor-code", title: "Трудовой кодекс РК", summary: "Труд", url: "https://adilet.zan.kz/rus/docs/K1500000414",
      meta: { official_ref: "№ 414-V", adopted_on: "2015-11-23", legal_status: "in_force" },
    });
    expect(ld).toMatchObject({
      "@context": "https://schema.org", "@type": "Legislation", name: "Трудовой кодекс РК",
      url: `${SITE}/library/labor-code`, legislationIdentifier: "№ 414-V", legislationDate: "2015-11-23",
      legislationJurisdiction: "KZ", legislationLegalForce: "InForce", isBasedOn: "https://adilet.zan.kz/rus/docs/K1500000414",
    });
    expect(lawJsonLd(SITE, { slug: "x", title: "X", summary: "", url: "", meta: { legal_status: "repealed" } }).legislationLegalForce).toBe("NotInForce");
    expect(lawJsonLd(SITE, { slug: "x", title: "X", summary: "", url: "", meta: { legal_status: "unknown" } })).not.toHaveProperty("legislationLegalForce");
  });

  it("JSON-LD cannot close its script tag, whatever a title contains", () => {
    const out = jsonLd({ name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("</script");
    expect(out).not.toContain("<");
    expect(JSON.parse(out).name).toBe("</script><script>alert(1)</script>");
  });

  it("the organization names the site and its search entry point", () => {
    const ld = organizationJsonLd(SITE);
    expect(ld["@graph"].map((n: { "@type": string }) => n["@type"])).toEqual(["Organization", "WebSite"]);
  });
});
