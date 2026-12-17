"use client";

import { useCallback, useEffect, useState } from "react";
import { Skeleton } from "@/components/Skeleton";
import ui from "@/components/ui.module.css";
import styles from "@/app/admin/admin.module.css";
import { api, errorText } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";
import { toast } from "@/lib/toast";
import { refreshPublicPages } from "@/app/admin/actions";

type Audit = components["schemas"]["AuditEntry"];
type Row = components["schemas"]["LawCompleteness"];
type Health = components["schemas"]["HealthOut"];

const ACTION_RU: Record<string, string> = {
  "landing.update": "Тексты главной",
  "plans.update": "Тарифы",
  "library.add": "Закон добавлен",
  "library.edit": "Закон изменён",
  "law_meta.update": "Сведения об акте",
};
const FIELD_RU: Record<string, string> = {
  official_ref: "реквизиты акта",
  adopted_on: "дата принятия",
  effective_on: "дата вступления в силу",
  last_amended_on: "дата последних изменений",
  published_on: "дата публикации",
  repealed_on: "дата утраты силы",
  meta_provenance: "откуда взяты сведения",
  meta_source_url: "ссылка на источник",
  legal_status: "статус",
};
const NOT_MEASURED_RU: Record<string, string> = {
  cloudflare_worker_errors: "ошибки ретранслятора Cloudflare (его журнал — в Cloudflare)",
  export_failures: "сбои экспорта (видны только в журнале API)",
  auth_failures: "неудачные входы (ограничиваются, но не считаются)",
  webhook_failures: "отклонённые вебхуки (ответ 4xx, не сохраняются)",
};
const dt = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("ru-RU") : "—");
const STATUS_VAL_RU: Record<string, string> = { unknown: "не проверен", in_force: "действует", repealed: "утратил силу" };
const short = (v: unknown) =>
  v === null || v === undefined || v === "" ? "пусто" : (STATUS_VAL_RU[String(v)] ?? String(v).slice(0, 80));

/** Who changed what in the admin area (#388), newest first. */
export function AuditPanel() {
  const [items, setItems] = useState<Audit[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    void api.GET("/v1/admin/audit").then(({ data, error }) => (data ? setItems(data.items) : setErr(errorText(error))));
  }, []);
  if (err) return <p role="alert">{err}</p>;
  if (!items) return <Skeleton h={200} />;
  if (!items.length) return <p className={ui.hint} data-testid="admin-audit">Изменений пока не было.</p>;
  return (
    <div className={styles.tableWrap} data-testid="admin-audit">
      <table className={styles.table}>
        <thead><tr><th>Когда</th><th>Кто</th><th>Что</th><th>Объект</th><th>Было → стало</th></tr></thead>
        <tbody>
          {items.map((e) => (
            <tr key={e.id} data-testid="audit-row">
              <td>{dt(e.at)}</td>
              <td>{e.actor ?? "удалённый аккаунт"}</td>
              <td>{ACTION_RU[e.action] ?? e.action}</td>
              <td>{e.target}</td>
              <td className={styles.diff}>
                {Object.keys({ ...(e.before ?? {}), ...(e.after ?? {}) }).slice(0, 6).map((k) => (
                  <div key={k}><b>{FIELD_RU[k] ?? k}:</b> {short(e.before?.[k])} → {short(e.after?.[k])}</div>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Official metadata of every library law: what is still empty, and a form to fill it in. */
export function MetaPanel() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await api.GET("/v1/admin/library/completeness");
    if (data) setRows(data.items);
    else setErr(errorText(error));
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (err) return <p role="alert">{err}</p>;
  if (!rows) return <Skeleton h={240} />;
  const complete = rows.filter((r) => r.missing.length === 0).length;
  return (
    <div className={styles.form} data-testid="admin-meta">
      <p className={ui.hint}>
        Заполнено полностью: {complete} из {rows.length}. Вносите только то, что проверили на adilet.zan.kz;
        пустое поле значит «неизвестно» — сайт так и покажет, ничего не придумывая. Дата загрузки текста в
        ZanNote — это не дата вступления закона в силу.
      </p>
      <ul className={styles.laws}>
        {rows.map((r) => <MetaRow key={r.slug} row={r} onSaved={load} />)}
      </ul>
    </div>
  );
}

type MetaForm = {
  official_ref: string; adopted_on: string; published_on: string; effective_on: string; last_amended_on: string;
  repealed_on: string; meta_source_url: string; meta_provenance: string; legal_status: "in_force" | "repealed" | "unknown";
};
const TEXT_FIELDS = [
  "official_ref", "adopted_on", "published_on", "effective_on", "last_amended_on", "repealed_on", "meta_source_url", "meta_provenance",
] as const;

function initialMeta(m: Row["meta"]): MetaForm {
  const out = Object.fromEntries(TEXT_FIELDS.map((k) => [k, m[k] ?? ""])) as Omit<MetaForm, "legal_status">;
  return { ...out, legal_status: (m.legal_status ?? "unknown") as MetaForm["legal_status"] };
}

function MetaRow({ row, onSaved }: { row: Row; onSaved: () => Promise<void> }) {
  const [v, setV] = useState<MetaForm>(() => initialMeta(row.meta));
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const nil = (s: string) => (s.trim() ? s.trim() : null);
    const { error } = await api.PUT("/v1/admin/library/{slug}/meta", {
      params: { path: { slug: row.slug } },
      // an empty field is sent as null: "not known", never a guess
      body: { ...Object.fromEntries(TEXT_FIELDS.map((k) => [k, nil(v[k])])), legal_status: v.legal_status },
    });
    setBusy(false);
    if (error) return toast(errorText(error));
    void refreshPublicPages().catch(() => undefined);
    toast("Сведения сохранены и записаны в журнал");
    await onSaved();
  }
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <li className={styles.law} data-testid="meta-row" data-slug={row.slug}>
      <div className={styles.lawHead}>
        <strong>{row.title}</strong>
        <span className={ui.hint} data-testid="meta-missing">
          {row.missing.length ? `Не заполнено: ${row.missing.map((k) => FIELD_RU[k] ?? k).join(", ")}` : "Всё заполнено"}
        </span>
      </div>
      <p className={ui.hint}>
        {row.loaded
          ? `Текст в ZanNote: ${row.fragments} фрагм., утративших силу — ${row.repealed_fragments}, с изменениями — ${row.amended_fragments}` +
            (row.latest_amendment_in_text ? `, последнее изменение в тексте — ${new Date(row.latest_amendment_in_text).toLocaleDateString("ru-RU")}` : "")
          : "Текст не загружен в библиотеку"}
        {row.checked_at ? ` · сверено ${dt(row.checked_at)}` : " · с официальным источником не сверялось"}
      </p>
      <details className={styles.metaEdit}>
      <summary data-testid="meta-edit">Изменить сведения</summary>
      <form className={styles.metaForm} onSubmit={save}>
        <label className={ui.field}><span>Реквизиты акта</span>
          <input maxLength={300} value={v.official_ref} onChange={set("official_ref")} placeholder="Кодекс РК от … № …" />
        </label>
        <label className={ui.field}><span>Дата принятия</span><input type="date" value={v.adopted_on} onChange={set("adopted_on")} /></label>
        <label className={ui.field}><span>Дата публикации</span><input type="date" value={v.published_on} onChange={set("published_on")} data-testid="meta-published" /></label>
        <label className={ui.field}><span>Вступил в силу</span><input type="date" value={v.effective_on} onChange={set("effective_on")} /></label>
        <label className={ui.field}><span>Последние изменения</span><input type="date" value={v.last_amended_on} onChange={set("last_amended_on")} /></label>
        <label className={ui.field}><span>Статус</span>
          <select value={v.legal_status} onChange={set("legal_status")}>
            <option value="unknown">Не проверен</option>
            <option value="in_force">Действует</option>
            <option value="repealed">Утратил силу</option>
          </select>
        </label>
        <label className={ui.field}><span>Утратил силу с</span>
          <input type="date" value={v.repealed_on} onChange={set("repealed_on")} disabled={v.legal_status !== "repealed"}
            title="Только для статуса «Утратил силу»" data-testid="meta-repealed" />
        </label>
        <label className={ui.field}><span>Ссылка на adilet.zan.kz</span>
          <input type="url" value={v.meta_source_url} onChange={set("meta_source_url")} placeholder="https://adilet.zan.kz/rus/docs/…" />
        </label>
        <label className={ui.field}><span>Откуда взяты сведения</span>
          <input maxLength={500} value={v.meta_provenance} onChange={set("meta_provenance")} placeholder="adilet.zan.kz, карточка документа, дата сверки" data-testid="meta-provenance" />
        </label>
        <p className={ui.hint}>Неизвестное оставьте пустым — оно будет показано как «нет данных».</p>
        <div><button className="btn" disabled={busy} data-testid="meta-save">{busy ? "Сохраняю…" : "Сохранить сведения"}</button></div>
      </form>
      </details>
    </li>
  );
}

/** System health (#388): measured now or counted in the database; nothing estimated. */
export function HealthPanel() {
  const [h, setH] = useState<Health | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await api.GET("/v1/admin/health");
    if (data) { setH(data); setErr(null); } else setErr(errorText(error));
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (err) return <p role="alert">{err}</p>;
  if (!h) return <Skeleton h={240} />;
  const n = (o: Record<string, number>, k: string) => o[k] ?? 0;
  const ok = (b: unknown) => (b ? "работает" : "недоступна");
  const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} МБ`;
  const calls = Object.entries(h.process_external_calls);
  const open = Object.entries(h.process_circuit_open).filter(([, x]) => x > 0).map(([k]) => k);
  const tiles: [string, string][] = [
    ["База данных", `${ok(h.database.ok)} · ${h.database.ms} мс · ${mb(Number(h.database.bytes))}`],
    ["Redis", `${ok(h.redis.ok)} · ${h.redis.ms} мс`],
    ["Проверок за 24 ч", `${Object.values(h.reviews_24h).reduce((a, b) => a + b, 0)} · ошибок ${n(h.reviews_24h, "failed")}`],
    ["Время проверки, медиана", h.review_seconds_median_24h === null ? "нет данных" : `${h.review_seconds_median_24h} с (макс. ${h.review_seconds_max_24h} с)`],
    ["Документов за 24 ч", `${Object.values(h.documents_24h).reduce((a, b) => a + b, 0)} · не обработано ${n(h.documents_24h, "failed")}`],
    ["Ответов ИИ за 24 ч", `${Object.values(h.answers_24h).reduce((a, b) => a + b, 0)} · «нет в источниках» ${n(h.answers_24h, "insufficient_context")}`],
    ["Задержка ответа p50 / p95", h.answer_ms_p50_24h === null ? "нет данных" : `${h.answer_ms_p50_24h} / ${h.answer_ms_p95_24h} мс`],
    ["Токены Gemini за 24 ч", `${n(h.tokens_24h, "prompt").toLocaleString("ru-RU")} вход · ${n(h.tokens_24h, "completion").toLocaleString("ru-RU")} выход`],
    ["Оригиналы файлов", `${n(h.stored_originals, "files")} шт. · ${mb(n(h.stored_originals, "bytes"))}`],
    ["Вебхуки за 24 ч", Object.entries(h.webhooks_24h).map(([k, x]) => `${k}: ${x}`).join(", ") || "не было"],
  ];
  return (
    <div className={styles.form} data-testid="admin-health">
      <div className={ui.row}>
        <span className={ui.hint}>Измерено {dt(h.measured_at)}</span>
        <button type="button" className={`btn btn-quiet ${ui.btnSmall}`} onClick={() => void load()} data-testid="health-refresh">Обновить</button>
      </div>
      <div className={styles.stats}>
        {tiles.map(([label, value]) => (
          <div key={label} className={styles.stat}><strong className={styles.statText}>{value}</strong><span>{label}</span></div>
        ))}
      </div>
      <section className={ui.card}>
        <h2>Внешние вызовы этого процесса API</h2>
        <p className={ui.hint}>Счётчики с момента запуска процесса, который ответил на запрос; фоновые проверки договоров идут в отдельном процессе и видны выше по базе.</p>
        <p data-testid="health-breakers">{open.length ? `Разомкнуто: ${open.join(", ")}` : "Все предохранители (circuit breaker) замкнуты"}</p>
        {calls.length ? (
          <ul>{calls.map(([k, x]) => <li key={k}>{k}: {x}</li>)}</ul>
        ) : <p className={ui.hint}>Внешних вызовов из этого процесса ещё не было.</p>}
      </section>
      <section className={ui.card}>
        <h2>Что не измеряется</h2>
        <ul data-testid="health-not-measured">{h.not_measured.map((k) => <li key={k}>{NOT_MEASURED_RU[k] ?? k}</li>)}</ul>
      </section>
    </div>
  );
}
