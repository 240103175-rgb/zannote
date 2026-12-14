import type { Metadata } from "next";
import { sharePreview } from "@/lib/seo";
import { PricingTable } from "@/components/PricingTable";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import styles from "../landing.module.css";
import doc from "../doc.module.css";

export const metadata: Metadata = {
  title: "Тарифы — ZanNote",
  ...sharePreview({ title: "Тарифы ZanNote: бесплатно, Pro и для команды", description: "3 проверки договоров в месяц бесплатно. Pro — 50 проверок и 1 000 вопросов за 3 990 ₸ в месяц." }),
};

const FAQ = [
  ["Можно ли начать бесплатно?", "Да. Бесплатный тариф не требует карты: 3 проверки договоров, 50 вопросов и 3 блокнота в месяц."],
  ["Как отменить подписку?", "В разделе «Тариф и оплата» нажмите «Отменить подписку». Тариф продолжит работать до конца оплаченного периода, потом аккаунт перейдёт на бесплатный. Отмену можно передумать до этой даты."],
  ["Что будет с документами, если лимит закончится?", "Ничего не удалится. Вы сможете читать блокноты и ответы; новые вопросы и проверки станут доступны с 1-го числа или сразу после перехода на платный тариф."],
  ["Как работает тариф «Команда»?", "Владелец блокнота приглашает коллег по ссылке с ролью «редактор» или «читатель». Блокноты, законы и договоры видны всей команде."],
  ["Нужен счёт на ТОО?", "Напишите на support@zannote.kz с реквизитами — выставим счёт и закрывающие документы."],
];

export default function Pricing() {
  return (
    <>
      <SiteHeader right={<UserMenu />} />
      <main id="main">
        <section className={`wrap ${styles.pricing}`} aria-labelledby="pricing-h" style={{ paddingTop: 56 }}>
          <h1 id="pricing-h">Тарифы</h1>
          <p className="muted" style={{ maxWidth: "60ch" }}>
            Платите помесячно, отменяйте в любой момент. Цены в тенге, НДС не облагается.
          </p>
          <PricingTable level={2} />
        </section>
        <section className={`wrap ${doc.faq}`} aria-labelledby="faq-h">
          <h2 id="faq-h">Частые вопросы</h2>
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
