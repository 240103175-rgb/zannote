import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { PricingButton } from "@/components/PricingButton";
import styles from "./landing.module.css";

const TIERS = [
  {
    plan: null,
    name: "Бесплатно",
    price: "0 ₸",
    note: "чтобы проверить на своих документах",
    items: ["3 блокнота", "50 вопросов в месяц", "Кодексы с adilet.zan.kz, PDF и DOCX"],
  },
  {
    plan: "pro" as const,
    name: "Pro",
    price: "3 990 ₸ / мес",
    note: "для бухгалтера, кадровика, юриста",
    items: ["50 блокнотов", "1 000 вопросов в месяц", "Вопросы из Telegram", "Публичные ссылки на ответы"],
  },
  {
    plan: "team" as const,
    name: "Команда",
    price: "14 990 ₸ / мес",
    note: "до 5 человек в компании",
    items: ["200 общих блокнотов", "5 000 вопросов в месяц", "Роли: редактор и читатель", "Счёт на ТОО"],
  },
];

export default function Landing() {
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
        <section className={`wrap ${styles.hero}`}>
          <div>
            <h1 className={styles.headline}>
              Ответ по закону РК, в котором видно, откуда взята каждая фраза.
            </h1>
            <p className={styles.lede}>
              Добавьте Трудовой или Налоговый кодекс с adilet.zan.kz и свои договоры. Спросите
              по-русски или по-казахски. ZanNote отвечает только по вашим источникам и подсвечивает
              пункт статьи, на который опирается.
            </p>
            <div className={styles.ctaRow}>
              <Link href="/login?utm_content=hero" className="btn">Попробовать бесплатно</Link>
              <span className="muted">Без карты. 50 вопросов в месяц.</span>
            </div>
          </div>

          <figure className={`${styles.demo} hl-reveal`} aria-label="Пример ответа с цитатой">
            <p className={styles.q}>Можно ли уволить сотрудника, пока он на больничном?</p>
            <p className={styles.a}>
              По общему правилу нет: по инициативе работодателя договор нельзя расторгнуть, пока
              работник временно нетрудоспособен, кроме оснований, перечисленных в самой норме.
              <span className="cite">ТК РК, ст. 54, п. 1</span>
            </p>
            <div className={styles.excerpt}>
              <p className={styles.excerptHead}>Трудовой кодекс РК, статья 54</p>
              <p className="law">
                1. <mark className="cited">Не допускается расторжение трудового договора по
                инициативе работодателя в период временной нетрудоспособности</mark> и пребывания
                работника в отпуске, за исключением случаев, предусмотренных подпунктами 1), 18),
                20) и 23) пункта 1 статьи 52 настоящего Кодекса.
              </p>
            </div>
            <figcaption className="disclaimer">Пример. Не является юридической консультацией.</figcaption>
          </figure>
        </section>

        <section className={`wrap ${styles.steps}`} aria-labelledby="how">
          <h2 id="how">Как это работает</h2>
          <ol>
            <li><strong>Соберите блокнот.</strong> Ссылка на adilet.zan.kz, PDF или DOCX договора.</li>
            <li><strong>Задайте вопрос.</strong> Обычными словами, как спросили бы коллегу.</li>
            <li><strong>Проверьте за секунду.</strong> Нажмите на ссылку — откроется нужный пункт статьи.</li>
          </ol>
          <p className="muted">
            Если в ваших источниках ответа нет, ZanNote так и скажет, а не придумает номер статьи.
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
