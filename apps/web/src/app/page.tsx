import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { PricingButton } from "@/components/PricingButton";
import { Snowfall } from "@/components/Snowfall";
import { comingYear, seasonFor } from "@/lib/season";
import styles from "./landing.module.css";

const TIERS = [
  {
    plan: null,
    name: "Бесплатно",
    price: "0 ₸",
    note: "чтобы проверить на своих документах",
    items: ["3 проверки договоров в месяц", "50 вопросов", "3 блокнота", "Кодексы с adilet.zan.kz, PDF и DOCX"],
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
        right={
          <>
            <a href="#pricing">Тарифы</a>
            <Link href="/login" className="btn btn-quiet">Войти</Link>
          </>
        }
      />
      <main>
        <div className={styles.band}>
        <Snowfall />
        {festive && (
          <p className={`wrap ${styles.festive}`} data-testid="festive">
            <span className={styles.greeting}>
              С наступающим {comingYear(now)} годом! Жаңа жылыңыз құтты болсын!
            </span>
            <span>
              Конец года — время продлевать и перезаключать договоры.{" "}
              <Link href="/login?utm_content=newyear">Проверьте их по закону до 31 декабря</Link>.
            </span>
          </p>
        )}
        <section className={`wrap ${styles.hero}`}>
          <div>
            <h1 className={styles.headline}>
              Проверьте договор по закону РК. Каждый пункт — со ссылкой на статью.
            </h1>
            <p className={styles.lede}>
              Загрузите трудовой договор или договор аренды и добавьте нужный кодекс с adilet.zan.kz.
              ZanNote пройдёт по каждому пункту, отметит, что противоречит закону, и откроет норму,
              на которую опирается вывод.
            </p>
            <div className={styles.ctaRow}>
              <Link href="/login?utm_content=hero" className="btn">Проверить договор бесплатно</Link>
              <span className="muted">Без карты. 3 проверки в месяц.</span>
            </div>
          </div>

          <figure className={`${styles.demo} hl-reveal`} aria-label="Пример проверки пункта договора">
            <p className={styles.clauseHead}>
              <span>Трудовой договор № 17, п. 3.1</span>
              <span className={styles.verdict}>Противоречит закону</span>
            </p>
            <p className={styles.clause}>
              Продолжительность рабочего времени работника составляет{" "}
              <span className={styles.breach}>48 часов в неделю</span>.
            </p>
            <p className={styles.a}>
              Закон ограничивает нормальную рабочую неделю сорока часами; договор не может
              устанавливать больше.
              <span className="cite">ТК РК, ст. 68, п. 1</span>
            </p>
            <div className={styles.excerpt}>
              <p className={styles.excerptHead}>Трудовой кодекс РК, статья 68</p>
              <p className="law">
                1. <mark className="cited">Нормальная продолжительность рабочего времени не должна
                превышать 40 часов в неделю.</mark>
              </p>
            </div>
            <figcaption className="disclaimer">Пример. Не является юридической консультацией.</figcaption>
          </figure>
        </section>
        </div>

        <section className={`wrap ${styles.steps}`} aria-labelledby="how">
          <h2 id="how">Как это работает</h2>
          <ol>
            <li><strong>Добавьте закон и договор.</strong> Ссылка на adilet.zan.kz, PDF или DOCX.</li>
            <li><strong>Нажмите «Проверить договор».</strong> ZanNote разберёт его на пункты и сверит каждый с нормами.</li>
            <li><strong>Смотрите нарушения.</strong> По каждому — цитата из договора и подсвеченный пункт статьи.</li>
          </ol>
          <p className="muted">
            Если в добавленных законах нет нормы для пункта, ZanNote так и напишет, а не придумает
            номер статьи. По тем же источникам можно задать и обычный вопрос — ответ тоже будет со ссылками.
          </p>
          <p className="muted">
            Общие вопросы о законе уже можно бесплатно задать государственному чат-боту на adilet.zan.kz.
            ZanNote нужен, когда вопрос — про ваш документ.
          </p>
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
      </main>
      <footer className={`wrap ${styles.footer}`}>
        <p className="disclaimer">
          ZanNote — справочный инструмент. Ответы не являются юридической консультацией; проверяйте
          актуальную редакцию на adilet.zan.kz.
        </p>
      </footer>
    </>
  );
}
