import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";

test("busca páginas de resultados finalizados, deduplica e reutiliza cache", async () => {
  const env = { NODE_ENV: process.env.NODE_ENV, RAPIDAPI_KEY: process.env.RAPIDAPI_KEY, RAPIDAPI_HOST: process.env.RAPIDAPI_HOST };
  const originalFetch = globalThis.fetch;
  const providerCalls = [];
  let server;
  process.env.NODE_ENV = "test";
  process.env.RAPIDAPI_KEY = "test-key";
  process.env.RAPIDAPI_HOST = "brasileirao-serie-a.p.rapidapi.com";
  globalThis.fetch = async (resource, options) => {
    const url = String(resource);
    if (url.startsWith("http://127.0.0.1:")) return originalFetch(resource, options);
    const parsed = new URL(url);
    providerCalls.push(parsed);
    const page = Number(parsed.searchParams.get("page"));
    const start = (page - 1) * 100;
    let data = Array.from({ length: page === 3 ? 2 : 100 }, (_, offset) => {
      const id = start + offset + 1;
      return { id, season: "2026", round: Math.ceil(id / 10), status: "finished", kickoff: new Date(Date.UTC(2026, 0, 1) + id * 60_000).toISOString(), homeTeam: { id: 1, name: "Vasco" }, awayTeam: { id: 2, name: "Santos" }, score: { home: 1, away: 0 } };
    });
    if (page === 2) data[0] = { ...data[0], id: 100 };
    if (page === 3) data[1] = { ...data[1], kickoff: null };
    const body = { data, meta: { season: 2026, page, limit: 100, total: 202 } };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const { app } = await import(`../server.js?results-route-test=${Date.now()}`);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = `http://127.0.0.1:${server.address().port}/api/matches/recent`;
    const [firstResponse, concurrentResponse] = await Promise.all([globalThis.fetch(url), globalThis.fetch(url)]);
    assert.equal(firstResponse.status, 200);
    assert.equal(concurrentResponse.status, 200);
    const result = await firstResponse.json();
    assert.equal(result.data.length, 201);
    assert.equal(result.data[0].id, 201);
    assert.equal(result.data.at(-1).kickoff, null);
    assert.equal(providerCalls.length, 3);
    assert.deepEqual(providerCalls.map(url => url.searchParams.get("page")), ["1", "2", "3"]);
    assert.ok(providerCalls.every(url => url.pathname === "/matches" && url.searchParams.get("season") === "2026" && url.searchParams.get("status") === "finished"));
    await globalThis.fetch(url);
    assert.equal(providerCalls.length, 3, "cache de arquivo impede chamadas adicionais");
  } finally {
    server?.close();
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(env)) value === undefined ? delete process.env[key] : process.env[key] = value;
  }
});
