"use client";

import type { Source } from "@/lib/api/client";
import { Spinner } from "./Skeleton";
import ui from "./ui.module.css";
import styles from "./GettingStarted.module.css";

type State = "done" | "active" | "busy" | "todo";
type Step = { title: string; text: string; state: State };

const STATE_RU: Record<State, string> = { done: "готово", active: "следующий шаг", busy: "идёт", todo: "позже" };

/** Example questions, offered only when a matching code is in the notebook, so they have an answer. */
const EXAMPLES: [RegExp, string[]][] = [
  [/трудов/i, [
    "Можно ли уволить работника в период временной нетрудоспособности?",
    "Какой максимальный испытательный срок при приёме на работу?",
    "Сколько дней длится ежегодный оплачиваемый отпуск?",
  ]],
  [/гражданск/i, ["Каков общий срок исковой давности?", "Когда договор считается заключённым?"]],
];

function stepsFor(canEdit: boolean, hasAny: boolean, hasReady: boolean, busy: boolean): Step[] {
  const first: Step = canEdit
    ? { title: "Добавьте документы", text: "Закон — ссылкой на adilet.zan.kz, договор — файлом PDF/DOCX или текстом. Форма — в панели «Документы».", state: hasAny ? "done" : "active" }
    : { title: "Документы добавит владелец", text: "У вас доступ на чтение: как только документ появится, здесь можно будет задавать вопросы.", state: hasAny ? "done" : "active" };
  return [
    first,
    {
      title: "Дождитесь обработки",
      text: "ZanNote делит документ на статьи и пункты: от нескольких секунд для договора до пары минут для большого кодекса.",
      state: hasReady ? "done" : busy ? "busy" : "todo",
    },
    {
      title: "Задайте вопрос",
      text: "Ответ придёт со ссылками на статьи. Нажмите на ссылку — откроется текст нормы с выделенным предложением.",
      state: hasReady ? "active" : "todo",
    },
  ];
}

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className={styles.steps}>
      {steps.map((st, i) => (
        <li key={st.title} data-state={st.state}>
          <span className={styles.mark} aria-hidden="true">
            {st.state === "done" ? "✓" : st.state === "busy" ? <Spinner /> : i + 1}
          </span>
          <div>
            <strong>{st.title}</strong> <span className="sr-only">({STATE_RU[st.state]})</span>
            <p>{st.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The empty notebook explains itself: three steps that tick off as the notebook fills up. */
export function GettingStarted({ sources, canEdit, onExample, onReview }: {
  sources: Source[]; canEdit: boolean; onExample: (q: string) => void; onReview: () => void;
}) {
  const ready = sources.filter((s) => s.status === "ready");
  const busy = sources.some((s) => s.status === "queued" || s.status === "processing");
  const steps = stepsFor(canEdit, sources.length > 0, ready.length > 0, busy);
  const examples = EXAMPLES.find(([re]) => ready.some((s) => re.test(s.title)))?.[1] ?? [];
  return (
    <section className={styles.box} aria-labelledby="gs-h" data-testid="getting-started">
      <h2 id="gs-h" className={styles.h}>{ready.length > 0 ? "Всё готово — задайте первый вопрос" : "С чего начать"}</h2>
      {ready.length > 0 ? (
        <p className={styles.lead}>
          Напишите вопрос в поле внизу. Ответ придёт со ссылками на статьи: нажмите на ссылку — откроется текст нормы,
          а нужное предложение будет выделено маркером. Если в документах ответа нет, ZanNote так и скажет.
        </p>
      ) : (
        <Steps steps={steps} />
      )}
      {examples.length > 0 && (
        <div className={styles.examples}>
          <p>Например, спросите:</p>
          {examples.map((q) => (
            <button type="button" key={q} className={styles.chip} onClick={() => onExample(q)} data-testid="example-q">{q}</button>
          ))}
        </div>
      )}
      {ready.length >= 2 && (
        <p className={styles.review}>
          Есть договор? <button type="button" className={ui.linkBtn} onClick={onReview}>Проверьте его целиком</button>
          {" "}— ZanNote сравнит каждый пункт с законом.
        </p>
      )}
    </section>
  );
}
