import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { PricingTable } from "@/components/PricingTable";
import { SiteFooter } from "@/components/SiteFooter";
import { UserMenu } from "@/components/UserMenu";
import { Snowfall } from "@/components/Snowfall";
import { ContractSheet, LawCards } from "@/components/landing/ContractSheet";
import { comingYear, seasonFor } from "@/lib/season";
import styles from "./landing.module.css";


// re-render hourly so seasonal content switches on/off by the calendar without a deploy
export const revalidate = 3600;

export default function Landing() {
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
                Проверьте договор по закону РК. <em>Как дотошный юрист — только за минуту.</em>
              </h1>
              <p className={styles.lede}>
                ZanNote читает ваш договор пункт за пунктом рядом с кодексом с adilet.zan.kz: обводит то,
                что нарушает закон, и пишет на полях, какая статья это запрещает.
              </p>
              <div className={styles.ctaRow}>
                <Link href="/register?utm_content=hero" className={`btn ${styles.cta}`}>Проверить свой договор</Link>
                <span className={styles.ctaNote}>Бесплатно, 3 проверки в месяц.<br />Карта не нужна.</span>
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
          <h2 id="how-h">Как это работает</h2>
          <ol className={styles.steps}>
            <li>
              <h3>Положите на стол закон и договор</h3>
              <p>Ссылка на кодекс с adilet.zan.kz, ваш договор в PDF или DOCX. Всё лежит в одном блокноте.</p>
            </li>
            <li>
              <h3>Нажмите «Проверить договор»</h3>
              <p>ZanNote разберёт договор на пункты и для каждого найдёт нормы в добавленных законах.</p>
            </li>
            <li>
              <h3>Прочитайте пометки</h3>
              <p>Что нарушает закон, что в порядке, где нормы нет. У каждого вывода — пункт статьи, один клик.</p>
            </li>
          </ol>
        </section>

        <section className={`wrap ${styles.trust}`} aria-labelledby="trust-h">
          <h2 id="trust-h" className={styles.quote}>
            «Если нормы нет — так и напишем. Мы не выдумываем статьи.»
          </h2>
          <ul className={styles.rules}>
            <li><strong>Нет подтверждённой нормы</strong>Пункт помечается «нормы в блокноте нет», а не «соответствует».</li>
            <li><strong>Модель недоступна</strong>Пункт «не проверен». Молчаливого «всё хорошо» не бывает.</li>
            <li><strong>Цитата из договора</strong>Только дословная. Перефраз не выдаётся за ваш текст.</li>
          </ul>
        </section>

        <section className={`wrap ${styles.versus}`} aria-labelledby="versus-h">
          <h2 id="versus-h">Общий вопрос или ваш договор</h2>
          <div className={styles.versusGrid}>
            <div>
              <h3>Чат-бот на adilet.zan.kz</h3>
              <p>Бесплатно отвечает на общие вопросы о законе. Если нужно просто узнать правило — начните с него.</p>
            </div>
            <div className={styles.versusUs}>
              <h3>ZanNote</h3>
              <p>
                Работает с вашими документами: проверяет договор пункт за пунктом, хранит законы и договоры
                команды в общих блокнотах и отвечает на вопросы по ним со ссылками. Данные хранятся в Казахстане.
              </p>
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
