import { describe, expect, it, vi } from "vitest";
import { errorText, resilientFetch } from "./client";

const req = (path: string, method = "GET") => new Request(`http://api.test${path}`, { method });

describe("resilientFetch", () => {
  it("passes a normal response through", async () => {
    const ok = new Response("{}", { status: 200 });
    expect(await resilientFetch(req("/v1/me"), async () => ok)).toBe(ok);
  });

  it("turns a refused connection into a readable error", async () => {
    const res = await resilientFetch(req("/v1/auth/login", "POST"), async () => { throw new TypeError("Failed to fetch"); });
    expect(res.status).toBe(503);
    expect(errorText(await res.json())).toMatch(/Нет связи с сервером/);
  });

  it("gives up on a request that never answers", async () => {
    vi.useFakeTimers();
    const hang = (r: Request) => new Promise<Response>((_, reject) => {
      r.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    });
    const pending = resilientFetch(req("/v1/auth/login", "POST"), hang as typeof fetch);
    await vi.advanceTimersByTimeAsync(20_000);
    const res = await pending;
    vi.useRealTimers();
    expect(errorText(await res.json())).toMatch(/не ответил вовремя/);
  });
});
