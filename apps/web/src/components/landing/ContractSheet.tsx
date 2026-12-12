import styles from "./ContractSheet.module.css";

/**
 * The hero: a real-looking employment contract on the desk, marked up the way a meticulous
 * lawyer does it — red pen circles around what breaks the law, notes in the margin with the
 * article, a blue stamp at the end. Every mark is the product's actual output format.
 * Pure markup + CSS; the drawing animation runs once and is skipped for reduced motion.
 */

/** A hand-drawn pen ellipse: the stroke overshoots its start, like a real quick circle. */
function Circled({ children }: { children: React.ReactNode }) {
  return (
    <span className={styles.circled}>
      {children}
      <svg viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true">
        <path
          pathLength={1}
          d="M22 38 C 8 22, 52 6, 108 6 C 160 6, 196 16, 192 33 C 188 50, 134 57, 86 55 C 40 53, 6 46, 10 30 C 13 19, 34 11, 58 9"
        />
      </svg>
    </span>
  );
}

function Tick() {
  return (
    <svg className={styles.tick} viewBox="0 0 40 30" aria-hidden="true">
      <path pathLength={1} d="M4 16 C 9 19, 12 23, 15 27 C 21 15, 28 8, 37 3" />
    </svg>
  );
}

function Arrow() {
  return (
    <svg className={styles.arrow} viewBox="0 0 60 24" aria-hidden="true">
      <path pathLength={1} d="M58 14 C 44 6, 24 4, 6 12 M6 12 L 14 5 M6 12 L 15 17" />
    </svg>
  );
}

function Stamp() {
  return (
    <svg className={styles.stamp} viewBox="0 0 200 200" role="img" aria-label="Печать: проверено ZanNote, 2 замечания" data-testid="stamp">
      <defs>
        <path id="stamp-ring" d="M100 100 m -74 0 a 74 74 0 1 1 148 0 a 74 74 0 1 1 -148 0" />
        {/* uneven ink: rubber stamps never print evenly */}
        <filter id="stamp-ink">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 1.6" result="holes" />
          <feComposite in="SourceGraphic" in2="holes" operator="in" result="inked" />
          <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="1" seed="3" result="w" />
          <feDisplacementMap in="inked" in2="w" scale="3" />
        </filter>
      </defs>
      <g filter="url(#stamp-ink)" fill="none" stroke="currentColor">
        <circle cx="100" cy="100" r="94" strokeWidth="4" />
        <circle cx="100" cy="100" r="58" strokeWidth="2" />
        <text fill="currentColor" stroke="none" fontSize="17" fontWeight="700" letterSpacing="2.2">
          <textPath href="#stamp-ring">ТЕКСЕРІЛДІ ★ ПРОВЕРЕНО ★ ZANNOTE ★</textPath>
        </text>
        <text x="100" y="104" textAnchor="middle" fill="currentColor" stroke="none" fontSize="46" fontWeight="800">2</text>
        <text x="100" y="128" textAnchor="middle" fill="currentColor" stroke="none" fontSize="14" fontWeight="700">ЗАМЕЧАНИЯ</text>
      </g>
    </svg>
  );
}

export function ContractSheet() {
  return (
    <figure className={styles.sheet} aria-label="Пример: трудовой договор с пометками ZanNote">
      <header className={styles.head}>
        <p className={styles.title}>Трудовой договор № 17</p>
        <p className={styles.place}>г. Алматы, 1 декабря 2026 г.</p>
      </header>
      <p className={styles.parties}>
        ТОО «Пример», именуемое в дальнейшем «Работодатель», и гражданка Сапарова А. К., именуемая
        «Работник», заключили настоящий договор о нижеследующем.
      </p>

      <ol className={styles.clauses}>
        <li data-k="36" data-v="conflict" style={{ "--i": 0 } as React.CSSProperties}>
          <p><b>2.1.</b> Работнику устанавливается испытательный срок продолжительностью <Circled>6 месяцев</Circled>.</p>
          <span className="sr-only">Противоречит закону.</span>
          <p className={styles.note} data-testid="note-36"><Arrow />не больше 3 мес.! <cite>ст. 36 ТК</cite></p>
        </li>
        <li data-k="68" data-v="conflict" style={{ "--i": 1 } as React.CSSProperties}>
          <p><b>3.1.</b> Продолжительность рабочего времени работника составляет <Circled>48 часов в неделю</Circled>.</p>
          <span className="sr-only">Противоречит закону.</span>
          <p className={styles.note} data-testid="note-68"><Arrow />норма — 40 ч! <cite>ст. 68 ТК</cite></p>
        </li>
        <li data-k="88" data-v="ok" style={{ "--i": 2 } as React.CSSProperties}>
          <p><b>3.2.</b> Работнику предоставляется ежегодный оплачиваемый трудовой отпуск продолжительностью 24 календарных дня.<Tick /></p>
          <span className="sr-only">Соответствует закону.</span>
          <p className={styles.note}>верно <cite>ст. 88 ТК</cite></p>
        </li>
        <li data-v="none" style={{ "--i": 3 } as React.CSSProperties}>
          <p><b>6.1.</b> Стороны обязуются не разглашать коммерческую тайну друг друга.<span className={styles.query}>?</span></p>
          <span className="sr-only">Нормы в добавленных законах нет.</span>
          <p className={styles.note}>в ТК нормы нет — не выдумываем</p>
        </li>
      </ol>

      <footer className={styles.sign}>
        <span>Работодатель ______________</span>
        <span>Работник ______________</span>
      </footer>
      <Stamp />
    </figure>
  );
}

/** The proof behind the margin notes: article excerpts like index cards on the desk. */
export function LawCards() {
  return (
    <div className={styles.cards}>
      <article className={styles.card} data-k="36">
        <p className={styles.cardSrc}>Трудовой кодекс РК</p>
        <h3>Статья 36, пункт 2</h3>
        <p className={styles.cardText}>
          Испытательный срок включается в трудовой стаж работника и <mark className="cited">не может превышать три месяца</mark>.
        </p>
      </article>
      <article className={styles.card} data-k="68">
        <p className={styles.cardSrc}>Трудовой кодекс РК</p>
        <h3>Статья 68, пункт 1</h3>
        <p className={styles.cardText}>
          Нормальная продолжительность рабочего времени <mark className="cited">не должна превышать 40 часов в неделю</mark>.
        </p>
      </article>
      <article className={styles.card} data-k="88">
        <p className={styles.cardSrc}>Трудовой кодекс РК</p>
        <h3>Статья 88, пункт 1</h3>
        <p className={styles.cardText}>
          Работникам предоставляется оплачиваемый ежегодный трудовой отпуск <mark className="cited">продолжительностью двадцать четыре календарных дня</mark>.
        </p>
      </article>
    </div>
  );
}
