"use client";

import { useEffect, useState } from "react";
import { Skeleton } from "@/components/Skeleton";
import ui from "@/components/ui.module.css";
import styles from "@/app/app/admin/admin.module.css";
import { api, errorText } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";

type Row = components["schemas"]["FunnelRow"];

const SOURCE_RU: Record<string, string> = {
  direct: "Без метки", untracked: "Визит не записан", public_answer: "Публичный ответ",
};
const share = (part: number, whole: number) => (whole ? ` (${Math.round((part / whole) * 100)}%)` : "");
const day7 = (r: Row) => (r.d7_eligible ? `${r.d7_returned} из ${r.d7_eligible}` : "рано");

function total(rows: Row[]): Row {
  const add = (k: Exclude<keyof Row, "source">) => rows.reduce((n, r) => n + r[k], 0);
  return {
    source: "Всего", visits: add("visits"), signups: add("signups"), activated: add("activated"),
    d7_eligible: add("d7_eligible"), d7_returned: add("d7_returned"),
  };
}

/** Where people come from and how far they get (#284). Counts only, the team is not included. */
export function FunnelPanel() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    void api.GET("/v1/admin/funnel").then(({ data, error }) => (data ? setRows(data.items) : setErr(errorText(error))));
  }, []);
  if (err) return <p role="alert">{err}</p>;
  if (!rows) return <Skeleton h={160} />;
  return (
    <div className={styles.funnel} data-testid="admin-funnel">
      <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Воронка по источникам">
        <table>
          <thead>
            <tr><th>Источник</th><th>Визиты</th><th>Регистрации</th><th>Получили результат</th><th>Вернулись через 7 дней</th></tr>
          </thead>
          <tbody>
            <FunnelRow row={total(rows)} testId="funnel-total" conversion={false} />
            {rows.map((r) => (
              <FunnelRow key={r.source} row={r} testId={`funnel-${r.source}`} conversion={r.source !== "untracked"} />
            ))}
          </tbody>
        </table>
      </div>
      <p className={ui.hint}>
        Визит — первый заход с одного браузера. Результат — ответ со ссылкой на статью или готовая проверка договора.
        Источник берётся из ссылки: zannote.kz/?utm_source=dm. Администраторы и удалённые аккаунты не считаются.
      </p>
    </div>
  );
}

/** `conversion`: visit → signup share; off where signups without a recorded visit are mixed in. */
function FunnelRow({ row, testId, conversion }: { row: Row; testId: string; conversion: boolean }) {
  return (
    <tr data-testid={testId}>
      <th scope="row">{SOURCE_RU[row.source] ?? row.source}</th>
      <td>{row.visits}</td>
      <td>{row.signups}{conversion ? share(row.signups, row.visits) : ""}</td>
      <td>{row.activated}{share(row.activated, row.signups)}</td>
      <td>{day7(row)}</td>
    </tr>
  );
}
