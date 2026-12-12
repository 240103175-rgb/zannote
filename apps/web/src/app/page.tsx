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

type Row = {
  no: string;
  clause: React.ReactNode;
  verdict: "conflict" | "compliant" | "none";
  article?: string;
  norm: React.ReactNode;
};

/** The hero's proof: four clauses of a real-looking contract, each wired to the norm it rests on. */
const ROWS: Row[] = [
  {
    no: "2.1",
    clause: <>Работнику устанавливается испытательный срок продолжительностью <span className="breach">6 месяцев</span>.</>,
    verdict: "conflict",
    article: "Статья 36, п. 2",
    norm: <>Испытательный срок включается в трудовой стаж работника и <mark className="cited">не может превышать три месяца</mark>.</>,
  },
  {
    no: "3.1",
    clause: <>Продолжительность рабочего времени работника составляет <span className="breach">48 часов в неделю</span>.</>,
    verdict: "conflict",
    article: "Статья 68, п. 1",
    norm: <>Нормальная продолжительность рабочего времени <mark className="cited">не должна превышать 40 часов в неделю</mark>.</>,
  },
  {
    no: "3.2",
    clause: <>Работнику предоставляется ежегодный оплачиваемый трудовой отпуск продолжительностью 24 календарных дня.</>,
    verdict: "compliant",
    article: "Статья 88, п. 1",
    norm: <>Работникам предоставляется оплачиваемый ежегодный трудовой отпуск <mark className="cited">продолжительностью двадцать четыре календарных дня</mark>.</>,
  },
  {
    no: "6.1",
    clause: <>Стороны обязуются не разглашать коммерческую тайну друг друга.</>,
    verdict: "none",
    norm: <>В добавленных законах нормы для этого пункта нет. ZanNote так и пишет, а не придумывает статью.</>,
  },
];

const VERDICT = { conflict: "Противоречит закону", compliant: "Соответствует", none: "Нормы в блокноте нет" };

export default function Landing() {
  const now = new Date();
  const festive = seasonFor(now) === "newyear";
  return (
    <>
      <SiteHeader
        right={
          <>
            <a href="#how" className="hide-sm">Как работает</a>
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
                Конец года — время продлевать договоры.{" "}
                <Link href="/login?utm_content=newyear">Проверьте их по закону до 31 декабря</Link>.
              </span>
            </p>
          )}
          <section className={`wrap ${styles.hero}`} aria-labelledby="hero-h">
            <h1 id="hero-h" className={styles.headline}>
              Проверьте договор по закону РК — пункт за пунктом.
            </h1>
            <div className={styles.heroSide}>
              <p className={styles.lede}>
                Добавьте договор и нужный кодекс с adilet.zan.kz. ZanNote сверит каждый пункт с законом,
                подчеркнёт то, что его нарушает, и покажет статью, на которой держится вывод.
              </p>
              <div className={styles.ctaRow}>
                <Link href="/login?utm_content=hero" className="btn">Проверить договор бесплатно</Link>
                <span className={styles.ctaNote}>Без карты. 3 проверки в месяц.</span>
              </div>
            </div>
          </section>

          <figure className={`wrap ${styles.board}`} aria-label="Пример: договор сверяется с Трудовым кодексом РК">
            <div className={styles.boardHead}>
              <div className={styles.docHead}>
                <span className={styles.docKind}>Ваш договор</span>
                <span className={styles.docTitle}>Трудовой договор № 17</span>
              </div>
              <div className={styles.summary} data-testid="board-summary">
                <strong>2 пункта противоречат закону</strong>
                <span>1 соответствует, для 1 нормы нет</span>
              </div>
              <div className={`${styles.docHead} ${styles.lawHead}`}>
                <span className={styles.docKind}>Закон</span>
                <span className={styles.docTitle}>Трудовой кодекс РК</span>
              </div>
            </div>
            <ol className={styles.rows}>
              {ROWS.map((r, i) => (
                <li key={r.no} className={styles.row} data-verdict={r.verdict} style={{ "--i": i } as React.CSSProperties}>
                  <div className={styles.clause}>
                    <span className={styles.no}>п. {r.no}</span>
                    <p className={styles.doc}>{r.clause}</p>
                    <span className={styles.pill}>{VERDICT[r.verdict]}</span>
                  </div>
                  <div className={styles.beam} aria-hidden="true"><span /></div>
                  <div className={styles.norm}>
                    {r.article && <span className={styles.no}>{r.article}</span>}
                    <p className={styles.doc}>{r.norm}</p>
                  </div>
                </li>
              ))}
            </ol>
            <figcaption className={styles.caption}>
              Пример. Нормы приведены по Трудовому кодексу РК. Проверка не заменяет юриста.
            </figcaption>
          </figure>
        </div>

        <section id="how" className={`wrap ${styles.how}`} aria-labelledby="how-h">
          <h2 id="how-h">Как это работает</h2>
          <ol className={styles.steps}>
            <li>
              <h3>Добавьте закон и договор</h3>
              <p>Ссылка на adilet.zan.kz, PDF или DOCX. Договор и законы лежат в одном блокноте.</p>
            </li>
            <li>
              <h3>Нажмите «Проверить договор»</h3>
              <p>ZanNote разберёт договор на пункты и для каждого найдёт нормы в добавленных законах.</p>
            </li>
            <li>
              <h3>Смотрите нарушения</h3>
              <p>У каждого вывода — цитата из договора и подсвеченный пункт статьи. Один клик, чтобы проверить.</p>
            </li>
          </ol>
        </section>

        <section className={`wrap ${styles.trust}`} aria-labelledby="trust-h">
          <div>
            <h2 id="trust-h">Вывод без нормы не показываем</h2>
            <p className={styles.sectionLede}>
              ИИ любит уверенно придумывать номера статей. В ZanNote каждый вывод проходит проверку:
              ссылка должна вести на пункт, который действительно есть в ваших источниках.
            </p>
          </div>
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
              <p>Бесплатно отвечает на общие вопросы о законе. Если нужно узнать правило — начните с него.</p>
            </div>
            <div className={styles.versusUs}>
              <h3>ZanNote</h3>
              <p>
                Работает с вашими документами: проверяет договор пункт за пунктом, хранит законы и
                договоры команды в общих блокнотах, отвечает на вопросы по ним со ссылками.
                Данные хранятся в Казахстане.
              </p>
            </div>
          </div>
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
          ZanNote — справочный инструмент, а не юридическая консультация. Проверяйте актуальную
          редакцию закона на adilet.zan.kz.
        </p>
      </footer>
    </>
  );
}
