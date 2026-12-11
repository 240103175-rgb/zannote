import http from "k6/http";
import { check } from "k6";
import { API, BASE, QUESTIONS, LAW, think, seedNotebook } from "./common.js";

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const name = (n) => ({ tags: { name: n } });

export function reader(h, state) {
  const list = http.get(`${API}/v1/notebooks`, { headers: h, ...name("list_notebooks") });
  check(list, { "list 200": (r) => r.status === 200 });
  think();
  const nb = state.notebook;
  if (!nb) { think(); return; }
  check(http.get(`${API}/v1/notebooks/${nb}`, { headers: h, ...name("get_notebook") }), { "nb 200": (r) => r.status === 200 });
  http.get(`${API}/v1/notebooks/${nb}/sources`, { headers: h, ...name("list_sources") });
  think();
  const answers = http.get(`${API}/v1/notebooks/${nb}/answers?limit=5`, { headers: h, ...name("list_answers") });
  const chunk = answers.json("items.0.sentences.0.citations.0.chunk_id");
  if (chunk) http.get(`${API}/v1/notebooks/${nb}/chunks/${chunk}`, { headers: h, ...name("get_chunk") });
  if (state.publicSlug) http.get(`${BASE}/a/${state.publicSlug}`, name("public_answer_page")); // SSR + cache
  think();
}

export function creator(h, state) {
  // a real user keeps working in their notebook; adds a new document each session step
  let nb = state.notebook;
  if (!nb) nb = seedNotebook(h);
  else http.post(`${API}/v1/notebooks/${nb}/sources/text`,
    JSON.stringify({ title: "Договор", text: `${LAW}\n${__VU}-${__ITER}-${Date.now()}` }),
    { headers: h, ...name("add_source") });
  if (!nb) { think(); return; } // free-plan notebook quota reached: expected; still a human pace
  think(); // ingestion happens meanwhile in the worker
  const r = http.post(`${API}/v1/notebooks/${nb}/questions`, JSON.stringify({ text: pick(QUESTIONS) }),
    { headers: h, ...name("ask_question") });
  check(r, { "ask 201/402/429": (x) => [201, 402, 429].includes(x.status) });
  if (r.status === 201 && r.json("status") === "ok" && !state.publicSlug) {
    const p = http.post(`${API}/v1/answers/${r.json("id")}/publish`, null, { headers: h, ...name("publish") });
    if (p.status === 200) state.publicSlug = p.json("public_slug");
  }
  state.notebook = nb;
  think();
}

export function power(h, state) {
  if (!state.notebook) state.notebook = seedNotebook(h);
  if (!state.notebook) { think(); return; }
  for (let i = 0; i < 3 && state.notebook; i++) {
    const r = http.post(`${API}/v1/notebooks/${state.notebook}/questions`, JSON.stringify({ text: pick(QUESTIONS) }),
      { headers: h, ...name("ask_question") });
    check(r, { "power ask ok": (x) => [201, 402, 429].includes(x.status) });
    const c = r.status === 201 ? r.json("sentences.0.citations.0.chunk_id") : null;
    if (c) http.get(`${API}/v1/notebooks/${state.notebook}/chunks/${c}`, { headers: h, ...name("get_chunk") });
    think();
  }
}

export function asyncHeavy(h, state) {
  state.notebook = state.notebook || seedNotebook(h);
  const nb = state.notebook;
  if (!nb) { think(); return; }
  const big = `${LAW}\n`.repeat(200) + `${Date.now()}-${__VU}`; // ~100 KB -> many chunks, many embed batches
  const r = http.post(`${API}/v1/notebooks/${nb}/sources/text`, JSON.stringify({ title: "Большой документ", text: big }),
    { headers: h, ...name("add_large_source") });
  check(r, { "upload 202": (x) => x.status === 202 || x.status === 409 });
  think();
}
