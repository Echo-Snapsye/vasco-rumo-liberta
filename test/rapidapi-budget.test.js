import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";

async function withBudgetServer(run, { initialTime = 1_800_000_000_000, provider = null } = {}) {
  const previousEnv = Object.fromEntries(["NODE_ENV", "RAPIDAPI_KEY", "RAPIDAPI_HOST", "ADMIN_PANEL_USER", "ADMIN_PANEL_PASSWORD"].map(key => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  const providerCalls = [];
  let now = initialTime;
  let server;
  process.env.NODE_ENV = "test";
  process.env.RAPIDAPI_KEY = "fake-budget-test-secret";
  process.env.RAPIDAPI_HOST = "brasileirao-serie-a.p.rapidapi.com";
  process.env.ADMIN_PANEL_USER = "budget-admin";
  process.env.ADMIN_PANEL_PASSWORD = "budget-test-password";
  Date.now = () => now;
  globalThis.fetch = async (resource, options) => {
    const url = String(resource);
    if (url.startsWith("http://127.0.0.1:")) return originalFetch(resource, options);
    const endpoint = new URL(url).pathname;
    providerCalls.push(endpoint);
    if (provider) return provider({ url, endpoint, options, providerCalls });
    const body = endpoint === "/matches"
      ? { data: [], meta: { total: 0 } }
      : { data: [] };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const moduleUrl = new URL(`../server.js?rapidapi-budget=${originalNow()}-${Math.random()}`, import.meta.url);
    const module = await import(moduleUrl.href);
    server = module.app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    await run({ ...module, base, providerCalls, getNow: () => now, setNow: value => { now = value; } });
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    }
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
    for (const [key, value] of Object.entries(previousEnv)) value === undefined ? delete process.env[key] : process.env[key] = value;
  }
}

async function fillCalls(providerGet, count) {
  for (let index = 0; index < count; index += 1) await providerGet(`/standings?seed=${index}`);
}

test("classifica corretamente as cinco faixas e seus limites", async () => {
  await withBudgetServer(async ({ protectionBand, rapidApiCallAllowed }) => {
    assert.deepEqual([0, 349, 350, 424, 425, 474, 475, 499, 500].map(value => protectionBand(value).id), [
      "normal", "normal", "warning", "warning", "reduced", "reduced", "core-only", "core-only", "exhausted",
    ]);
    assert.equal(rapidApiCallAllowed("/stats/top-scorers", 424), true);
    assert.equal(rapidApiCallAllowed("/stats/top-scorers", 425), false);
    assert.equal(rapidApiCallAllowed("/matches/live?season=2026", 475), true);
    assert.equal(rapidApiCallAllowed("/matches?status=finished", 475), false);
    assert.equal(rapidApiCallAllowed("/standings", 499), true);
    assert.equal(rapidApiCallAllowed("/standings", 500), false);
  });
});

test("bloqueia antes do fetch externo e ainda serve cache mesmo após 500", async () => {
  await withBudgetServer(async ({ app, base, providerGet, providerCalls, rapidApiUsageSnapshot }) => {
    const cached = await fetch(`${base}/api/statistics/scorers`);
    assert.equal(cached.status, 200);
    await fillCalls(providerGet, 499);
    const before = providerCalls.length;
    assert.equal((await fetch(`${base}/api/statistics/scorers`)).status, 200, "cache válido continua acessível acima do limite");
    const blocked = await fetch(`${base}/api/statistics/assists`);
    assert.equal(blocked.status, 429);
    assert.match((await blocked.json()).error, /proteção da franquia/i);
    assert.equal((await fetch(`${base}/api/standings`)).status, 429, "o teto de 500 também bloqueia recursos centrais");
    assert.equal(providerCalls.length, before);
    const snapshot = rapidApiUsageSnapshot();
    assert.equal(snapshot.monthly.calls, 500);
    assert.equal(snapshot.protection.id, "exhausted");
    assert.equal(snapshot.protection.blockedAttempts["/stats/top-assists"], 1);
  });
});

test("a partir de 425 suspende ranking, perfil, elenco e escalação sem chamar o provedor", async () => {
  await withBudgetServer(async ({ base, providerGet, providerCalls, rapidApiUsageSnapshot }) => {
    await fillCalls(providerGet, 425);
    const before = providerCalls.length;
    const responses = await Promise.all([
      fetch(`${base}/api/statistics/scorers`),
      fetch(`${base}/api/players/77`),
      fetch(`${base}/api/teams/vasco/squad`),
      fetch(`${base}/api/matches/77/lineup`),
    ]);
    assert.deepEqual(responses.map(response => response.status), [429, 429, 429, 429]);
    assert.equal(providerCalls.length, before);
    assert.equal(rapidApiUsageSnapshot().monthly.calls, 425);
    assert.deepEqual(Object.keys(rapidApiUsageSnapshot().protection.blockedAttempts).sort(), [
      "/matches/{id}", "/players/{id}", "/stats/top-scorers", "/teams/{id}/squad",
    ]);
  });
});

test("cache vencido é devolvido identificado como desatualizado quando o limite bloqueia a atualização", async () => {
  const start = Date.parse("2026-12-15T12:00:00.000Z");
  await withBudgetServer(async ({ base, providerGet, providerCalls, getNow, setNow }) => {
    const first = await fetch(`${base}/api/statistics/scorers`);
    assert.equal(first.status, 200);
    setNow(getNow() + 25 * 60 * 60_000);
    await fillCalls(providerGet, 499);
    assert.equal(providerCalls.length, 500);
    const before = providerCalls.length;
    const response = await fetch(`${base}/api/statistics/scorers`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.stale, true);
    assert.match(payload.warning, /proteção da franquia/i);
    assert.equal(providerCalls.length, before);
  }, { initialTime: start });
});

test("requisições simultâneas da mesma chave compartilham reserva e chamada externa", async () => {
  let release;
  let markStarted;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { markStarted = resolve; });
  await withBudgetServer(async ({ base, providerCalls, rapidApiUsageSnapshot }) => {
    const requests = Promise.all([
      fetch(`${base}/api/statistics/scorers`),
      fetch(`${base}/api/statistics/scorers`),
    ]);
    await started;
    await new Promise(resolve => setTimeout(resolve, 15));
    assert.equal(providerCalls.length, 1);
    assert.equal(rapidApiUsageSnapshot().monthly.calls, 1);
    release();
    const responses = await requests;
    assert.deepEqual(responses.map(response => response.status), [200, 200]);
    assert.equal(providerCalls.length, 1);
  }, { provider: async () => {
    markStarted();
    await gate;
    return new Response(JSON.stringify({ data: [] }), { status: 200, headers: { "content-type": "application/json" } });
  } });
});

test("chamadas de recursos diferentes não gastam duas vezes a última cota", async () => {
  await withBudgetServer(async ({ providerGet, providerCalls, rapidApiUsageSnapshot }) => {
    await fillCalls(providerGet, 499);
    const results = await Promise.allSettled([
      providerGet("/standings?winner=first"),
      providerGet("/matches/next?winner=second"),
    ]);
    assert.deepEqual(results.map(result => result.status).sort(), ["fulfilled", "rejected"]);
    assert.equal(providerCalls.length, 500);
    assert.equal(rapidApiUsageSnapshot().monthly.calls, 500);
    assert.equal(rapidApiUsageSnapshot().protection.id, "exhausted");
  });
});

test("timeout e HTTP 429 após fetch entram na contabilização", async () => {
  let response429 = false;
  await withBudgetServer(async ({ providerGet, rapidApiUsageSnapshot }) => {
    await assert.rejects(providerGet("/standings?timeout=1"), error => error.name === "TimeoutError");
    response429 = true;
    await assert.rejects(providerGet("/matches/next?rate=1"), error => error.status === 429);
    const usage = rapidApiUsageSnapshot().monthly;
    assert.equal(usage.calls, 2);
    assert.equal(usage.failures, 2);
    assert.equal(usage.rateLimited, 1);
  }, { provider: async ({ endpoint }) => {
    if (endpoint === "/standings") throw new DOMException("simulated timeout", "TimeoutError");
    return response429
      ? new Response(JSON.stringify({ error: "limited" }), { status: 429, headers: { "retry-after": "0" } })
      : new Response(JSON.stringify({ data: [] }), { status: 200 });
  } });
});

test("POST /api/refresh prioriza núcleo e deixa resultados em cache a partir de 475", async () => {
  await withBudgetServer(async ({ base, providerGet, providerCalls, rapidApiUsageSnapshot }) => {
    await fillCalls(providerGet, 475);
    const before = providerCalls.length;
    const response = await fetch(`${base}/api/refresh`, { method: "POST" });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.partial, true);
    assert.deepEqual(result.blockedResources, ["/matches"]);
    assert.deepEqual(providerCalls.slice(before).sort(), ["/matches/next", "/standings"]);
    const usage = rapidApiUsageSnapshot().monthly;
    assert.equal(usage.blockedAttempts["/matches"], undefined, "a rota nem tentou consultar resultados históricos");
    assert.equal(usage.cacheMisses, 2, "somente os caches de próximos jogos e classificação foram consultados");
  });
});

test("timers automáticos permanecem ativos e não alteram seus intervalos", async () => {
  const source = await readFile(new URL("../public/script.js", import.meta.url), "utf8");
  assert.match(source, /imminentMatchWindow\(\) \? 60_000 : nearMatchWindow\(\) \? 5 \* 60_000 : 15 \* 60_000/);
  assert.match(source, /setInterval\(tickMatchClocks, 1000\)/);
  await withBudgetServer(async ({ rapidApiCallAllowed }) => {
    assert.equal(rapidApiCallAllowed("/standings", 475), true);
    assert.equal(rapidApiCallAllowed("/matches/live", 475), true);
  });
});

test("o contador mensal vira à meia-noite de Brasília e não presume chamadas anteriores", async () => {
  await withBudgetServer(async ({ providerGet, rapidApiUsageSnapshot, setNow }) => {
    setNow(Date.parse("2026-12-01T02:59:59.000Z"));
    await providerGet("/standings?before-midnight=1");
    assert.equal(rapidApiUsageSnapshot().month, "2026-11");
    assert.equal(rapidApiUsageSnapshot().monthly.calls, 1);
    setNow(Date.parse("2026-12-01T03:00:00.000Z"));
    assert.equal(rapidApiUsageSnapshot().month, "2026-12");
    assert.equal(rapidApiUsageSnapshot().monthly.calls, 0);
    await providerGet("/standings?after-midnight=1");
    assert.equal(rapidApiUsageSnapshot().monthly.calls, 1);
  }, { initialTime: Date.parse("2026-12-01T02:59:59.000Z") });
});

test("monitor exibe faixa sem revelar a chave", async () => {
  await withBudgetServer(async ({ base, rapidApiUsageSnapshot }) => {
    const authorization = `Basic ${Buffer.from("budget-admin:budget-test-password").toString("base64")}`;
    const response = await fetch(`${base}/api/admin/rapidapi-usage`, { headers: { authorization } });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.protection.id, "normal");
    assert.equal(body.monthly.calls, 0, "nenhum consumo anterior é presumido");
    assert.doesNotMatch(JSON.stringify(body), /fake-budget-test-secret|RAPIDAPI_KEY|RapidAPI-Key/i);
    assert.doesNotMatch(JSON.stringify(rapidApiUsageSnapshot()), /fake-budget-test-secret|RAPIDAPI_KEY/i);
  });
});
