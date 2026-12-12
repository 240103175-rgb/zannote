import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { PricingButton } from "@/components/PricingButton";
import { Snowfall } from "@/components/Snowfall";
import { ContractSheet, LawCards } from "@/components/landing/ContractSheet";
import { comingYear, seasonFor } from "@/lib/season";
import styles from "./landing.module.css";

const TIERS = [
  {
    plan: null,
    name: "Бесплатно",
    price: "0 ₸",
    note: "чтобы проверить на своих документах",
    items: ["3 проверки договоров в месяц", "50 вопросов", "3 блокнота", "Кодексы РК уже внутри"],
  },
  {
    plan: "pro" as const,
    name: "Pro",
    price: "3 990 ₸ / мес",
    note: "для бухгалтера, кадровика, юриста",
    items: ["50 проверок договоров в месяц", "1 000 вопросов", "50 блокнотов", "Вопросы из Telegram"],
  },
  {
    plan: "team" as const,
    name: "Команда",
    price: "14 990 ₸ / мес",
    note: "до 5 человек в компании",
    items: ["300 проверок договоров в месяц", "5 000 вопросов", "200 общих блокнотов", "Роли: редактор и читатель", "Счёт на ТОО"],
  },
];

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
          <>
            <a href="#how" className="hide-sm">Как работает</a>
            <a href="#pricing">Тарифы</a>
            <Link href="/login" className="btn btn-quiet">Войти</Link>
          </>
        }
      />
      <main>
        {/* the desk: dark lamp-green, a pool of warm light, your contract under the lamp */}
        <div className={styles.desk}>
          <Snowfall rgb="246, 241, 228" count={46} />
          {festive && (
            <p className={`wrap ${styles.festive}`} data-testid="festive">
              <span className={styles.greeting}>С наступающим {comingYear(now)}! Жаңа жылыңыз құтты болсын!</span>
              <span>
                Конец года — время продлевать договоры.{" "}
                <Link href="/login?utm_content=newyear">Проверьте их до 31 декабря</Link>.
              </span>
            </p>
          )}
          <section className={`wrap ${styles.hero}`} aria-labelledby="hero-h">
            <div className={styles.pitch}>
              <h1 id="hero-h" className={styles.headline}>
                Проверьте договор по закону РК. <em>Как дотошный юрист — только за минуту.</em>
              </h1>
              <p className={styles.lede}>
                Загрузите договор — кодексы РК уже лежат у нас на полке. ZanNote читает его пункт за
                пунктом, обводит то, что нарушает закон, и пишет на полях, какая статья это запрещает.
              </p>
              <div className={styles.ctaRow}>
                <Link href="/login?utm_content=hero" className={`btn ${styles.cta}`}>Проверить свой договор</Link>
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
              <h3>Положите на стол договор</h3>
              <p>PDF, DOCX или просто текст. Законы искать и скачивать не нужно — они уже внутри.</p>
            </li>
            <li>
              <h3>Нажмите «Проверить договор»</h3>
              <p>ZanNote разберёт договор на пункты и для каждого найдёт нормы в кодексах РК.</p>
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

        <section className={`wrap ${styles.library}`} aria-labelledby="library-h">
          <div>
            <h2 id="library-h">Кодексы РК уже на полке</h2>
            <p className={styles.sectionLede}>
              Ничего не нужно искать и скачивать. Действующие редакции кодексов хранятся в ZanNote
              и обновляются каждую ночь. Вы приносите только свои документы.
            </p>
          </div>
          <ul className={styles.books} aria-label="Кодексы в библиотеке ZanNote">
            <li data-tone="green"><span>Трудовой кодекс</span></li>
            <li data-tone="wine"><span>Гражданский кодекс. Общая часть</span></li>
            <li data-tone="navy"><span>Гражданский кодекс. Особенная часть</span></li>
            <li data-tone="brown"><span>Предпринимательский кодекс</span></li>
            <li data-tone="yours"><span>Ваши договоры</span></li>
          </ul>
        </section>

        <section id="pricing" className={`wrap ${styles.pricing}`} aria-labelledby="pricing-h">
          <h2 id="pricing-h">Тарифы</h2>
          <div className={styles.tiers}>
            {TIERS.map((t) => (
              <div key={t.name} className={styles.tier} data-plan={t.plan ?? "free"}>
                <h3>{t.name}</h3>
                <p className={styles.price}>{t.price}</p>
                <p className="muted">{t.note}</p>
                <ul>{t.items.map((i) => <li key={i}>{i}</li>)}</ul>
                {t.plan ? (
                  <PricingButton plan={t.plan} />
                ) : (
                  <Link href="/login?utm_content=pricing_free" className="btn btn-quiet">Начать бесплатно</Link>
                )}
              </div>
            ))}
          </div>
        </section>
        </div>
      </main>
      <footer className={`wrap ${styles.footer}`}>
        <p className={styles.signoff}>Проверено ZanNote</p>
        <p className="disclaimer">
          Сделано в Казахстане. ZanNote — справочный инструмент, а не юридическая консультация.
          Тексты кодексов обновляются ежедневно по официальной публикации.
        </p>
      </footer>
    </>
  );
}
