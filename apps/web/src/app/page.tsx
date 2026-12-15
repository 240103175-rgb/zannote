import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { PricingTable } from "@/components/PricingTable";
import { SiteFooter } from "@/components/SiteFooter";
import { UserMenu } from "@/components/UserMenu";
import { Snowfall } from "@/components/Snowfall";
import { ContractSheet, LawCards } from "@/components/landing/ContractSheet";
import { comingYear, seasonFor } from "@/lib/season";
import { loadLanding } from "@/lib/siteContent";
import styles from "./landing.module.css";


// re-render every minute: the admin's texts (#265) and the seasonal content show up without a deploy
export const revalidate = 60;

export default async function Landing() {
  const t = await loadLanding();
  const now = new Date();
  const festive = seasonFor(now) === "newyear";
  return (
    <>
      <SiteHeader
        tone="dark"
        right={
          <UserMenu
            extra={
              <>
                <a href="#how" className="hide-sm">Как работает</a>
                <a href="#pricing" className="hide-sm">Тарифы</a>
              </>
            }
          />
        }
      />
      <main id="main">
        {/* the desk: dark lamp-green, a pool of warm light, your contract under the lamp */}
        <div className={styles.desk}>
          <Snowfall rgb="246, 241, 228" count={46} />
          {t.announcement && (
            <p className={`wrap ${styles.festive}`} data-testid="announcement" role="status">
              <span>{t.announcement}</span>
            </p>
          )}
          {festive && (
            <p className={`wrap ${styles.festive}`} data-testid="festive">
              <span className={styles.greeting}>С наступающим {comingYear(now)}! Жаңа жылыңыз құтты болсын!</span>
              <span>
                Конец года — время продлевать договоры.{" "}
                <Link href="/register?utm_content=newyear">Проверьте их до 31 декабря</Link>.
              </span>
            </p>
          )}
          <section className={`wrap ${styles.hero}`} aria-labelledby="hero-h">
            <div className={styles.pitch}>
              <h1 id="hero-h" className={styles.headline}>
                {t.hero_title} <em>{t.hero_accent}</em>
              </h1>
              <p className={styles.lede}>{t.hero_lede}</p>
              <div className={styles.ctaRow}>
                <Link href="/register?utm_content=hero" className={`btn ${styles.cta}`}>{t.cta_label}</Link>
                <span className={styles.ctaNote}>{t.cta_note}</span>
              </div>
            </div>
            <ContractSheet />
          </section>

          <section className={`wrap ${styles.proof}`} aria-labelledby="proof-h">
            <h2 id="proof-h" className={styles.proofHead}>
              У каждой пометки на полях есть статья. <span className={styles.hoverHint}>Наведите на пометку — карточка со статьёй поднимется.</span>
            </h2>
            <LawCards />
          </section>
        </div>

        <div className={styles.below}>
        <section id="how" className={`wrap ${styles.how}`} aria-labelledby="how-h">
          <h2 id="how-h">{t.how_title}</h2>
          <ol className={styles.steps}>
            <li><h3>{t.step1_title}</h3><p>{t.step1_text}</p></li>
            <li><h3>{t.step2_title}</h3><p>{t.step2_text}</p></li>
            <li><h3>{t.step3_title}</h3><p>{t.step3_text}</p></li>
          </ol>
        </section>

        <section className={`wrap ${styles.trust}`} aria-labelledby="trust-h">
          <h2 id="trust-h" className={styles.quote}>
            {t.trust_quote}
          </h2>
          <ul className={styles.rules}>
            <li><strong>Нет подтверждённой нормы</strong>Пункт помечается «нормы в блокноте нет», а не «соответствует».</li>
            <li><strong>Модель недоступна</strong>Пункт «не проверен». Молчаливого «всё хорошо» не бывает.</li>
            <li><strong>Цитата из договора</strong>Только дословная. Перефраз не выдаётся за ваш текст.</li>
          </ul>
        </section>

        <section className={`wrap ${styles.versus}`} aria-labelledby="versus-h">
          <h2 id="versus-h">{t.versus_title}</h2>
          <div className={styles.versusGrid}>
            <div>
              <h3>Чат-бот на adilet.zan.kz</h3>
              <p>{t.versus_adilet}</p>
            </div>
            <div className={styles.versusUs}>
              <h3>ZanNote</h3>
              <p>{t.versus_us}</p>
            </div>
          </div>
        </section>

        <section id="pricing" className={`wrap ${styles.pricing}`} aria-labelledby="pricing-h">
          <h2 id="pricing-h">Тарифы</h2>
          <PricingTable />
        </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
