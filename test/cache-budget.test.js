import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";

test("partida a 18 horas não reduz para 15 min o cache de jogos e classificação", async () => {
  const env = { NODE_ENV: process.env.NODE_ENV, RAPIDAPI_KEY: process.env.RAPIDAPI_KEY, RAPIDAPI_HOST: process.env.RAPIDAPI_HOST };
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  const providerCalls = [];
  let clock = originalNow();
  let server;
  process.env.NODE_ENV = "test";
  process.env.RAPIDAPI_KEY = "test-key";
  process.env.RAPIDAPI_HOST = "brasileirao-serie-a.p.rapidapi.com";
  Date.now = () => clock;
  globalThis.fetch = async (resource, options) => {
    const url = String(resource);
    if (url.startsWith("http://127.0.0.1:")) return originalFetch(resource, options);
    const parsed = new URL(url);
    providerCalls.push(parsed.pathname);
    let body;
    if (parsed.pathname === "/matches/next") {
      body = { data: [{ id: 7301, season: "2026", round: 20, status: "scheduled", kickoff: new Date(clock + 18 * 60 * 60_000).toISOString(), homeTeam: { id: 1, name: "Vasco" }, awayTeam: { id: 2, name: "Santos" } }] };
    } else if (parsed.pathname === "/standings" || parsed.pathname === "/matches") {
      body = { data: [] };
    } else {
      throw new Error(`Unexpected provider endpoint: ${parsed.pathname}`);
    }
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const { app } = await import(`../server.js?cache-budget-test=${originalNow()}`);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await globalThis.fetch(`${base}/api/standings`)).status, 200);
    assert.equal(providerCalls.filter(path => path === "/matches/next").length, 1);
    assert.equal(providerCalls.filter(path => path === "/standings").length, 1);

    clock += 20 * 60_000;
    assert.equal((await globalThis.fetch(`${base}/api/standings`)).status, 200);
    assert.equal((await globalThis.fetch(`${base}/api/matches/next`)).status, 200);
    assert.equal(providerCalls.filter(path => path === "/matches/next").length, 1, "jogo distante não consulta a API novamente após 15 minutos");
    assert.equal(providerCalls.filter(path => path === "/standings").length, 1, "classificação compartilha a janela de atualização correta");
  } finally {
    server?.close();
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
    for (const [key, value] of Object.entries(env)) value === undefined ? delete process.env[key] : process.env[key] = value;
  }
});

test("partida dentro da janela mantém cache curto para sincronização", async () => {
  const env = { NODE_ENV: process.env.NODE_ENV, RAPIDAPI_KEY: process.env.RAPIDAPI_KEY, RAPIDAPI_HOST: process.env.RAPIDAPI_HOST };
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  const providerCalls = [];
  let clock = originalNow();
  let server;
  process.env.NODE_ENV = "test";
  process.env.RAPIDAPI_KEY = "test-key";
  process.env.RAPIDAPI_HOST = "brasileirao-serie-a.p.rapidapi.com";
  Date.now = () => clock;
  globalThis.fetch = async (resource, options) => {
    const url = String(resource);
    if (url.startsWith("http://127.0.0.1:")) return originalFetch(resource, options);
    const parsed = new URL(url);
    providerCalls.push(parsed.pathname);
    const body = parsed.pathname === "/matches/next"
      ? { data: [{ id: 7302, season: "2026", round: 20, status: "scheduled", kickoff: new Date(clock + 90 * 60_000).toISOString(), homeTeam: { id: 1, name: "Vasco" }, awayTeam: { id: 2, name: "Santos" } }] }
      : { data: [] };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const { app } = await import(`../server.js?near-cache-test=${originalNow()}`);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await globalThis.fetch(`${base}/api/standings`)).status, 200);
    clock += 16 * 60_000;
    assert.equal((await globalThis.fetch(`${base}/api/standings`)).status, 200);
    assert.equal(providerCalls.filter(path => path === "/matches/next").length, 2, "jogo próximo atualiza após 15 minutos");
    assert.equal(providerCalls.filter(path => path === "/standings").length, 2, "classificação mantém atualização curta em dia de jogo");
  } finally {
    server?.close();
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
    for (const [key, value] of Object.entries(env)) value === undefined ? delete process.env[key] : process.env[key] = value;
  }
});
