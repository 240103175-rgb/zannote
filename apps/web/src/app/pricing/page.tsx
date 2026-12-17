import type { Metadata } from "next";
import { sharePreview } from "@/lib/seo";
import { PricingTable } from "@/components/PricingTable";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import styles from "../landing.module.css";
import doc from "../doc.module.css";
import { getT } from "@/lib/i18n/server";
import { canonical } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { ...META, title: t("pr.meta"), alternates: canonical("/pricing") };
}

const META: Metadata = {
  ...sharePreview({ title: "Тарифы ZanNote: бесплатно, Pro и для команды", description: "3 проверки договоров в месяц бесплатно. Pro — 50 проверок и 1 000 вопросов за 3 990 ₸ в месяц." }),
};

const FAQ = [1, 2, 3, 4, 5] as const;

export default async function Pricing() {
  const { t } = await getT();
  return (
    <>
      <SiteHeader right={<UserMenu />} />
      <main id="main" className="noselect">
        <section className={`wrap ${styles.pricing}`} aria-labelledby="pricing-h" style={{ paddingTop: 56 }}>
          <h1 id="pricing-h">{t("pr.title")}</h1>
          <p className="muted" style={{ maxWidth: "60ch" }}>
            {t("pr.lede")}
          </p>
          <PricingTable level={2} />
        </section>
        <section className={`wrap ${doc.faq}`} aria-labelledby="faq-h">
          <h2 id="faq-h">{t("pr.faq")}</h2>
          {FAQ.map((n) => (
            <details key={n}>
              <summary>{t(`pr.q${n}`)}</summary>
              <p>{t(`pr.a${n}`)}</p>
            </details>
          ))}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
