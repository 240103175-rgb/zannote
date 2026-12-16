import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { PricingTable } from "@/components/PricingTable";
import { SiteFooter } from "@/components/SiteFooter";
import { UserMenu } from "@/components/UserMenu";
import { Snowfall } from "@/components/Snowfall";
import { ContractSheet, LawCards } from "@/components/landing/ContractSheet";
import { HeroPanels } from "@/components/landing/HeroPanels";
import { Reveal } from "@/components/landing/Reveal";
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
        {/* #301: the night band — forest black, an emerald glow, the five panels */}
        <div className={styles.night}>
          <Snowfall rgb="221, 237, 229" count={40} />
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
            <p className={styles.eyebrow}><span className={styles.dot} />Право Казахстана · ответы со ссылкой на статью</p>
            <h1 id="hero-h" className={styles.headline}>
              {t.hero_title} <em>{t.hero_accent}</em>
            </h1>
            <div className={styles.heroFoot}>
              <p className={styles.lede}>{t.hero_lede}</p>
              <div className={styles.ctaRow}>
                <Link href="/register?utm_content=hero" className={`btn ${styles.cta}`}>{t.cta_label}</Link>
                <a href="#contract" className={styles.ctaGhost}>Посмотреть пример ↓</a>
                <span className={styles.ctaNote}>{t.cta_note}</span>
              </div>
            </div>
            <HeroPanels />
          </section>
        </div>

        {/* the contract demo: a split screen, the marked-up sheet on the right */}
        <div className={styles.desk}>
          <section id="contract" className={`wrap ${styles.split}`} aria-labelledby="proof-h" data-reveal>
            <div className={styles.splitText}>
              <p className={styles.kicker}>01 — Анализ договора</p>
              <h2 id="proof-h" className={styles.proofHead}>У каждой пометки на полях есть статья.</h2>
              <p className={styles.splitLede}>
                Загрузите договор — ZanNote сверит пункты с нормами из библиотеки, отметит то, что
                противоречит закону, и приложит дословную цитату статьи. Решение остаётся за вами:
                это справочный инструмент, а не юридическая консультация.
              </p>
              <ol className={styles.legend}>
                <li><i data-k="breach" />Красным — пункт противоречит норме</li>
                <li><i data-k="marker" />Жёлтым — норма, которая это доказывает</li>
                <li><i data-k="ok" />Зелёным — пункт соответствует закону</li>
              </ol>
            </div>
            <ContractSheet />
          </section>

          <section className={`wrap ${styles.proof}`} aria-label="Статьи к пометкам" data-reveal>
            <p className={styles.hoverHint}>Наведите на пометку — карточка со статьёй поднимется.</p>
            <LawCards />
          </section>
        </div>

        <div className={styles.below}>
        <section id="how" className={`wrap ${styles.how}`} aria-labelledby="how-h" data-reveal>
          <p className={styles.kicker}>02 — Вопросы к документам</p>
          <h2 id="how-h">{t.how_title}</h2>
          <ol className={styles.steps}>
            <li><h3>{t.step1_title}</h3><p>{t.step1_text}</p></li>
            <li><h3>{t.step2_title}</h3><p>{t.step2_text}</p></li>
            <li><h3>{t.step3_title}</h3><p>{t.step3_text}</p></li>
          </ol>
        </section>

        <section className={`wrap ${styles.trust}`} aria-labelledby="trust-h" data-reveal>
          <h2 id="trust-h" className={styles.quote}>
            {t.trust_quote}
          </h2>
          <ul className={styles.rules}>
            <li><strong>Нет подтверждённой нормы</strong>Пункт помечается «нормы в блокноте нет», а не «соответствует».</li>
            <li><strong>Модель недоступна</strong>Пункт «не проверен». Молчаливого «всё хорошо» не бывает.</li>
            <li><strong>Цитата из договора</strong>Только дословная. Перефраз не выдаётся за ваш текст.</li>
          </ul>
        </section>

        <section className={`wrap ${styles.versus}`} aria-labelledby="versus-h" data-reveal>
          <p className={styles.kicker}>03 — Почему не просто чат-бот</p>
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

        <section id="pricing" className={`wrap ${styles.pricing}`} aria-labelledby="pricing-h" data-reveal>
          <p className={styles.kicker}>04 — Тарифы</p>
          <h2 id="pricing-h">Тарифы</h2>
          <PricingTable />
        </section>

        <section className={styles.finale} aria-labelledby="finale-h" data-reveal>
          <div className="wrap">
            <h2 id="finale-h" className={styles.finaleHead}>Работать с законом — <em>яснее.</em></h2>
            <div className={styles.ctaRow}>
              <Link href="/register?utm_content=final" className={`btn ${styles.cta}`}>{t.cta_label}</Link>
              <Link href="/library" className={styles.ctaGhost}>Открыть библиотеку законов →</Link>
            </div>
          </div>
        </section>
        </div>
        <Reveal />
      </main>
      <SiteFooter />
    </>
  );
}
