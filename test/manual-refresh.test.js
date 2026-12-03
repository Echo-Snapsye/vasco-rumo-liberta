import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";

test("refresh manual aceita uma chamada, bloqueia antes do provedor e libera após 15 minutos", async () => {
  const oldEnv = { NODE_ENV: process.env.NODE_ENV, RAPIDAPI_KEY: process.env.RAPIDAPI_KEY, RAPIDAPI_HOST: process.env.RAPIDAPI_HOST };
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  const providerCalls = [];
  let now = 1_000_000;
  let server;
  process.env.NODE_ENV = "test";
  process.env.RAPIDAPI_KEY = "test-key";
  process.env.RAPIDAPI_HOST = "brasileirao-serie-a.p.rapidapi.com";
  Date.now = () => now;
  globalThis.fetch = async (resource, options) => {
    const url = String(resource);
    if (url.startsWith("http://127.0.0.1:")) return originalFetch(resource, options);
    const endpoint = new URL(url).pathname;
    providerCalls.push(endpoint);
    const body = endpoint === "/matches/next"
      ? { data: [] }
      : endpoint === "/matches"
        ? { data: [], meta: { total: 0 } }
        : { data: [] };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const { app } = await import(`../server.js?manual-refresh-test=${originalNow()}`);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = `http://127.0.0.1:${server.address().port}/api/refresh`;

    const first = await fetch(url, { method: "POST" });
    assert.equal(first.status, 200);
    assert.deepEqual(providerCalls.sort(), ["/matches", "/matches/next", "/standings"]);
    const callsAfterFirstRefresh = providerCalls.length;

    const blocked = await fetch(url, { method: "POST" });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get("retry-after"), "900");
    const blockedBody = await blocked.json();
    assert.equal(blockedBody.retryAfterSeconds, 900);
    assert.match(blockedBody.error, /aguarde até completar 15 minutos/i);
    assert.match(blockedBody.error, /atualizações automáticas continuam funcionando/i);
    assert.equal(providerCalls.length, callsAfterFirstRefresh, "requisição recusada não alcança o provedor");

    now += 15 * 60_000 - 1;
    assert.equal((await fetch(url, { method: "POST" })).status, 429);
    assert.equal(providerCalls.length, callsAfterFirstRefresh, "limite é mantido até completar os 15 minutos");

    now += 1;
    assert.equal((await fetch(url, { method: "POST" })).status, 200);
    assert.equal(providerCalls.length, callsAfterFirstRefresh + 3, "a nova atualização passa no limite após 15 minutos");
  } finally {
    server?.close();
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
    for (const [key, value] of Object.entries(oldEnv)) value === undefined ? delete process.env[key] : process.env[key] = value;
  }
});

test("duas solicitações manuais simultâneas só iniciam uma atualização externa", async () => {
  const oldEnv = { NODE_ENV: process.env.NODE_ENV, RAPIDAPI_KEY: process.env.RAPIDAPI_KEY, RAPIDAPI_HOST: process.env.RAPIDAPI_HOST };
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  const providerCalls = [];
  let now = 2_000_000;
  let releaseProvider;
  const providerGate = new Promise(resolve => { releaseProvider = resolve; });
  let server;
  process.env.NODE_ENV = "test";
  process.env.RAPIDAPI_KEY = "test-key";
  process.env.RAPIDAPI_HOST = "brasileirao-serie-a.p.rapidapi.com";
  Date.now = () => now;
  globalThis.fetch = async (resource, options) => {
    const url = String(resource);
    if (url.startsWith("http://127.0.0.1:")) return originalFetch(resource, options);
    const endpoint = new URL(url).pathname;
    providerCalls.push(endpoint);
    await providerGate;
    const body = endpoint === "/matches/next"
      ? { data: [] }
      : endpoint === "/matches"
        ? { data: [], meta: { total: 0 } }
        : { data: [] };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const { app } = await import(`../server.js?manual-refresh-concurrent-test=${originalNow()}`);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = `http://127.0.0.1:${server.address().port}/api/refresh`;
    let resolveFirstResponse;
    const firstResponse = new Promise(resolve => { resolveFirstResponse = resolve; });
    const requests = Promise.all([
      fetch(url, { method: "POST" }).then(response => { resolveFirstResponse(response); return response; }),
      fetch(url, { method: "POST" }).then(response => { resolveFirstResponse(response); return response; }),
    ]);

    const fastest = await firstResponse;
    assert.equal(fastest.status, 429, "a resposta rápida é a solicitação bloqueada; a aceita segue aguardando o provedor");
    assert.equal(providerCalls.length, 2, "somente a atualização aceita iniciou os endpoints de agenda e resultados antes da resposta");
    assert.ok(providerCalls.every(endpoint => ["/matches/next", "/matches"].includes(endpoint)));

    releaseProvider();
    const responses = await requests;
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 429]);
    assert.deepEqual(providerCalls.sort(), ["/matches", "/matches/next", "/standings"]);
  } finally {
    releaseProvider();
    server?.close();
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
    for (const [key, value] of Object.entries(oldEnv)) value === undefined ? delete process.env[key] : process.env[key] = value;
  }
});
