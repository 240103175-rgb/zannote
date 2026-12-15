"use client";

import { useCallback, useEffect, useState } from "react";
import { Skeleton } from "@/components/Skeleton";
import ui from "@/components/ui.module.css";
import styles from "@/app/app/admin/admin.module.css";
import { PLAN_RU, api, errorText } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";
import { LANDING_DEFAULTS, LANDING_FORM, mergeLanding, type Landing } from "@/lib/siteContent";
import { toast } from "@/lib/toast";
import { refreshPublicPages } from "@/app/app/admin/actions";

type Stats = components["schemas"]["AdminStatsOut"];
type PlanRow = components["schemas"]["PlanOut"];
type Law = components["schemas"]["AdminLawOut"];

const STATUS_RU: Record<string, string> = {
  ready: "готов", queued: "в очереди", processing: "обрабатывается",
  failed_retryable: "ошибка, повторим", failed: "ошибка", missing: "не загружен",
};
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

export function StatsPanel() {
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    void api.GET("/v1/admin/stats").then(({ data, error }) => (data ? setS(data) : setErr(errorText(error))));
  }, []);
  if (err) return <p role="alert">{err}</p>;
  if (!s) return <Skeleton h={160} />;
  const tiles: [string, number][] = [
    ["Пользователей", s.users], ["Новых за 7 дней", s.users_7d], ["Блокнотов", s.notebooks],
    ["Документов", s.sources], ["Вопросов", s.questions], ["Вопросов за 7 дней", s.questions_7d],
    ["Ответов со ссылками", s.answers.ok ?? 0], ["Отказов «нет в источниках»", s.answers.insufficient_context ?? 0],
    ["Проверок договоров", sum(s.reviews)], ["Проверок за 7 дней", s.reviews_7d],
    ["Платных подписок", sum(s.paid_subscriptions)],
  ];
  return (
    <div className={styles.stats} data-testid="admin-stats">
      {tiles.map(([label, n]) => (
        <div key={label} className={styles.stat}><strong>{n.toLocaleString("ru-RU")}</strong><span>{label}</span></div>
      ))}
    </div>
  );
}

export function LandingEditor() {
  const [vals, setVals] = useState<Landing | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void api.GET("/v1/site/content").then(({ data }) => setVals(mergeLanding(data?.landing)));
  }, []);
  if (!vals) return <Skeleton h={300} />;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!vals) return;
    setBusy(true);
    // store only what differs from the default: changing a default later still reaches the site
    const changed = Object.fromEntries(Object.entries(vals).filter(([k, v]) => v.trim() !== LANDING_DEFAULTS[k as keyof Landing]));
    const { error } = await api.PUT("/v1/admin/site/landing", { body: { values: changed } });
    if (!error) await refreshPublicPages().catch(() => undefined);
    setBusy(false);
    toast(error ? errorText(error) : "Сохранено. Главная уже обновлена.");
  }

  return (
    <form className={styles.form} onSubmit={save} data-testid="admin-landing">
      <p className={ui.hint}>Пустое поле — вернуть текст по умолчанию (объявление пустым не показывается).</p>
      {LANDING_FORM.map((f) => (
        <label key={f.key} className={ui.field}>
          <span>{f.label}</span>
          {f.long ? (
            <textarea maxLength={f.max} value={vals[f.key]} data-testid={`landing-${f.key}`}
              onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} />
          ) : (
            <input maxLength={f.max} value={vals[f.key]} data-testid={`landing-${f.key}`}
              onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} />
          )}
          <span className={styles.count}>{vals[f.key].length} / {f.max}</span>
        </label>
      ))}
      <div className={ui.row}>
        <button className="btn" disabled={busy} data-testid="landing-save">{busy ? "Сохраняю…" : "Сохранить"}</button>
        <a href="/" target="_blank" rel="noreferrer">Открыть главную</a>
      </div>
    </form>
  );
}

export function PlansEditor() {
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void api.GET("/v1/billing/plans").then(({ data }) => setRows(data?.items ?? [])); }, []);
  if (!rows) return <Skeleton h={220} />;

  const set = (i: number, k: keyof Omit<PlanRow, "plan">, v: string) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, [k]: Math.max(0, Number(v) || 0) } : r)));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await api.PUT("/v1/admin/plans", { body: { items: rows ?? [] } });
    if (!error) await refreshPublicPages().catch(() => undefined);
    setBusy(false);
    if (data) setRows(data.items);
    toast(error ? errorText(error) : "Тарифы сохранены. Лимиты действуют сразу.");
  }
  const fields: [keyof Omit<PlanRow, "plan">, string][] = [
    ["price_kzt", "Цена, ₸ в месяц"], ["reviews", "Проверок договоров в месяц"],
    ["questions", "Вопросов в месяц"], ["notebooks", "Блокнотов"],
  ];
  return (
    <form className={styles.form} onSubmit={save} data-testid="admin-plans">
      <p className={styles.warn}>
        Цена здесь — то, что видно на сайте. Реальное списание делает Polar по цене продукта в кабинете
        Polar: поменяйте цену и там, иначе на сайте и в оплате будут разные суммы.
      </p>
      <div className={styles.plans}>
        {rows.map((r, i) => (
          <fieldset key={r.plan} data-testid={`plan-${r.plan}`}>
            <legend>{PLAN_RU[r.plan]}</legend>
            {fields.map(([k, label]) => (
              <label key={k} className={ui.field}>
                <span>{label}</span>
                <input type="number" min={k === "notebooks" ? 1 : 0} value={r[k]} data-testid={`plan-${r.plan}-${k}`}
                  onChange={(e) => set(i, k, e.target.value)} />
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <div><button className="btn" disabled={busy} data-testid="plans-save">{busy ? "Сохраняю…" : "Сохранить тарифы"}</button></div>
    </form>
  );
}

export function LibraryEditor() {
  const [laws, setLaws] = useState<Law[] | null>(null);
  const load = useCallback(async () => {
    const { data } = await api.GET("/v1/admin/library");
    setLaws(data?.items ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);
  // keep polling while a law is still being processed
  useEffect(() => {
    if (!laws?.some((l) => l.status === "queued" || l.status === "processing")) return;
    const t = setTimeout(() => void load(), 4000);
    return () => clearTimeout(t);
  }, [laws, load]);

  return (
    <div className={styles.form} data-testid="admin-library">
      <AddLaw onAdded={setLaws} />
      {!laws ? <Skeleton h={200} /> : (
        <ul className={styles.laws}>
          {laws.map((l) => <LawRow key={l.slug} law={l} onChange={setLaws} />)}
        </ul>
      )}
    </div>
  );
}

function AddLaw({ onAdded }: { onAdded: (laws: Law[]) => void }) {
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const isUrl = /^https?:\/\//i.test(source.trim());
    const { data, error } = await api.POST("/v1/admin/library", {
      body: { title, summary, ...(isUrl ? { url: source.trim() } : { text: source }) },
    });
    setBusy(false);
    if (error) return toast(errorText(error));
    void refreshPublicPages().catch(() => undefined);
    onAdded(data.items);
    setTitle(""); setSummary(""); setSource("");
    toast("Закон добавлен. Он появится в библиотеке, когда обработка закончится.");
  }
  return (
    <form className={ui.card} onSubmit={add} data-testid="law-add">
      <h2>Добавить закон в библиотеку</h2>
      <label className={ui.field}><span>Название</span>
        <input required minLength={2} maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} data-testid="law-title" />
      </label>
      <label className={ui.field}><span>Коротко, о чём закон</span>
        <input maxLength={500} value={summary} onChange={(e) => setSummary(e.target.value)} data-testid="law-summary" />
      </label>
      <label className={ui.field}><span>Ссылка на adilet.zan.kz или полный текст закона</span>
        <textarea required value={source} onChange={(e) => setSource(e.target.value)} data-testid="law-source" />
      </label>
      <p className={ui.hint}>Большой кодекс обрабатывается долго и тратит бесплатную квоту Gemini — добавляйте по одному.</p>
      <div><button className="btn" disabled={busy} data-testid="law-submit">{busy ? "Добавляю…" : "Добавить"}</button></div>
    </form>
  );
}

function LawRow({ law, onChange }: { law: Law; onChange: (laws: Law[]) => void }) {
  const [title, setTitle] = useState(law.title);
  const [summary, setSummary] = useState(law.summary);
  async function patch(body: { title?: string; summary?: string; hidden?: boolean }, done: string) {
    const { data, error } = await api.PATCH("/v1/admin/library/{slug}", { params: { path: { slug: law.slug } }, body });
    if (error) return toast(errorText(error));
    void refreshPublicPages().catch(() => undefined);
    onChange(data.items);
    toast(done);
  }
  return (
    <li className={styles.law} data-hidden={law.hidden} data-testid="admin-law">
      <div className={styles.lawHead}>
        <strong>{law.title}</strong>
        <span className={ui.hint}>
          {STATUS_RU[law.status] ?? law.status}{law.chunk_count ? ` · ${law.chunk_count} фрагм.` : ""}
          {law.custom ? " · добавлен вами" : " · встроенный"}{law.hidden ? " · скрыт" : ""}
        </span>
      </div>
      <div className={ui.row}>
        <input aria-label="Название" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input aria-label="Описание" value={summary} onChange={(e) => setSummary(e.target.value)} />
        <button type="button" className={`btn btn-quiet ${ui.btnSmall}`} onClick={() => void patch({ title, summary }, "Сохранено")}>
          Сохранить
        </button>
        <button type="button" className={`btn btn-quiet ${ui.btnSmall}`} data-testid="law-toggle"
          onClick={() => void patch({ hidden: !law.hidden }, law.hidden ? "Закон снова виден" : "Закон скрыт")}>
          {law.hidden ? "Показать" : "Скрыть"}
        </button>
      </div>
    </li>
  );
}
