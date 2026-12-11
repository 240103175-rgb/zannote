// Shared helpers for protocol + browser scenarios.
import http from "k6/http";
import { check, sleep } from "k6";

export const BASE = __ENV.BASE_URL || "https://dev.zannote.kz";
export const API = __ENV.API_URL || `${BASE}/api`;
const cfg = JSON.parse(open("../config/tiers.json"));
export const TIER = cfg.tiers[__ENV.TIER || "1k"];
export const THINK = cfg.think_time_s;

export const LAW = `Статья 54. Ограничение расторжения трудового договора
1. Не допускается расторжение трудового договора по инициативе работодателя в период временной нетрудоспособности работника.
Статья 56. Расторжение по инициативе работника
1. Работник вправе расторгнуть трудовой договор, предупредив работодателя за один месяц.`;
export const QUESTIONS = [
  "Можно ли расторгнуть договор в период временной нетрудоспособности?",
  "За сколько работник должен предупредить работодателя?",
  "статья 54 расторжение по инициативе работодателя",
];

const randomIntBetween = (a, b) => Math.floor(Math.random() * (b - a + 1) + a);

export function think() {
  sleep(randomIntBetween(THINK / 2, THINK * 1.5)); // realistic think time, mean = THINK
}

// Real auth tokens: every VU logs in once (dev-login is enabled only on dev/load envs).
export function login() {
  const email = `lt-${__ENV.TIER}-${__VU}-${Date.now()}@load.zannote.kz`;
  const r = http.post(`${API}/v1/auth/dev-login`, JSON.stringify({ email, display_name: "load" }),
    { headers: { "Content-Type": "application/json" }, tags: { name: "login" } });
  check(r, { "login 200": (x) => x.status === 200 });
  return { Authorization: `Bearer ${r.json("token")}`, "Content-Type": "application/json" };
}

export function seedNotebook(h) {
  const nb = http.post(`${API}/v1/notebooks`, JSON.stringify({ title: `lt ${__VU}` }), { headers: h, tags: { name: "create_notebook" } });
  if (nb.status !== 201) return null;
  const id = nb.json("id");
  // dynamic payload so dedup (content hash) never short-circuits ingestion
  http.post(`${API}/v1/notebooks/${id}/sources/text`,
    JSON.stringify({ title: "ТК (нагрузка)", text: `${LAW}\n${__VU}-${__ITER}-${Date.now()}` }),
    { headers: h, tags: { name: "add_source" } });
  return id;
}
