"use client";

import type { Source } from "@/lib/api/client";
import { useT } from "@/lib/i18n/client";
import type { Key, T } from "@/lib/i18n/core";
import { Spinner } from "./Skeleton";
import ui from "./ui.module.css";
import styles from "./GettingStarted.module.css";

type State = "done" | "active" | "busy" | "todo";
type Step = { title: string; text: string; state: State };

/** Example questions, offered only when a matching code is in the notebook, so they have an answer. */
const EXAMPLES: [RegExp, Key[]][] = [
  [/трудов|еңбек|labou?r/i, ["gs.q.labour1", "gs.q.labour2", "gs.q.labour3"]],
  [/гражданск|азаматтық|civil/i, ["gs.q.civil1", "gs.q.civil2"]],
];

function stepsFor(t: T, canEdit: boolean, hasAny: boolean, hasReady: boolean, busy: boolean): Step[] {
  const first: Step = canEdit
    ? { title: t("gs.addDocs"), text: t("gs.addDocsText"), state: hasAny ? "done" : "active" }
    : { title: t("gs.ownerAdds"), text: t("gs.ownerAddsText"), state: hasAny ? "done" : "active" };
  return [
    first,
    { title: t("gs.wait"), text: t("gs.waitText"), state: hasReady ? "done" : busy ? "busy" : "todo" },
    { title: t("gs.ask"), text: t("gs.askText"), state: hasReady ? "active" : "todo" },
  ];
}

function Steps({ steps }: { steps: Step[] }) {
  const { t } = useT();
  return (
    <ol className={styles.steps}>
      {steps.map((st, i) => (
        <li key={st.title} data-state={st.state}>
          <span className={styles.mark} aria-hidden="true">
            {st.state === "done" ? "✓" : st.state === "busy" ? <Spinner /> : i + 1}
          </span>
          <div>
            <strong>{st.title}</strong> <span className="sr-only">({t(`gs.state.${st.state}`)})</span>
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
  const { t } = useT();
  const ready = sources.filter((s) => s.status === "ready");
  const busy = sources.some((s) => s.status === "queued" || s.status === "processing");
  const steps = stepsFor(t, canEdit, sources.length > 0, ready.length > 0, busy);
  const examples = (EXAMPLES.find(([re]) => ready.some((s) => re.test(s.title)))?.[1] ?? []).map((k) => t(k));
  return (
    <section className={styles.box} aria-labelledby="gs-h" data-testid="getting-started">
      <h2 id="gs-h" className={styles.h}>{ready.length > 0 ? t("gs.ready") : t("gs.start")}</h2>
      {ready.length > 0 ? (
        <p className={styles.lead}>
          {t("gs.readyText")}
        </p>
      ) : (
        <Steps steps={steps} />
      )}
      {examples.length > 0 && (
        <div className={styles.examples}>
          <p>{t("gs.forExample")}</p>
          {examples.map((q) => (
            <button type="button" key={q} className={styles.chip} onClick={() => onExample(q)} data-testid="example-q">{q}</button>
          ))}
        </div>
      )}
      {ready.length >= 2 && (
        <p className={styles.review}>
          {t("gs.haveContract")} <button type="button" className={ui.linkBtn} onClick={onReview}>{t("gs.checkWhole")}</button>
          {" "}{t("gs.compare")}
        </p>
      )}
    </section>
  );
}
