import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";

const adminHeader = (user, password) => `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;

test("conta somente saída real à RapidAPI, cache, painel autenticado e sem segredos", async () => {
  const oldEnv = { NODE_ENV: process.env.NODE_ENV, RAPIDAPI_KEY: process.env.RAPIDAPI_KEY, RAPIDAPI_HOST: process.env.RAPIDAPI_HOST, ADMIN_PANEL_USER: process.env.ADMIN_PANEL_USER, ADMIN_PANEL_PASSWORD: process.env.ADMIN_PANEL_PASSWORD };
  const originalFetch = globalThis.fetch;
  const providerCalls = [];
  let server;
  Object.assign(process.env, { NODE_ENV: "test", RAPIDAPI_KEY: "fake-secret-for-test", RAPIDAPI_HOST: "brasileirao-serie-a.p.rapidapi.com", ADMIN_PANEL_USER: "admin-test", ADMIN_PANEL_PASSWORD: "strong-test-password" });
  globalThis.fetch = async (resource, options) => {
    const url = String(resource);
    if (url.startsWith("http://127.0.0.1:")) return originalFetch(resource, options);
    providerCalls.push(url);
    return new Response(JSON.stringify({ data: [{ id: 1, name: "Vasco" }] }), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const { app } = await import(`../server.js?monitor-success=${Date.now()}`);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const publicPanel = await fetch(`${base}/admin/rapidapi`);
    assert.equal(publicPanel.status, 401);
    assert.match(publicPanel.headers.get("www-authenticate"), /Basic/);
    assert.equal((await fetch(`${base}/api/admin/rapidapi-usage`)).status, 401);
    assert.equal((await fetch(`${base}/api/admin/rapidapi-usage`, { headers: { authorization: adminHeader("admin-test", "wrong-password") } })).status, 401);

    assert.equal((await fetch(`${base}/api/teams`)).status, 200);
    assert.equal((await fetch(`${base}/api/teams`)).status, 200);
    assert.equal(providerCalls.length, 1, "a resposta servida do cache não chama o provedor");

    const headers = { authorization: adminHeader("admin-test", "strong-test-password") };
    const page = await fetch(`${base}/admin/rapidapi`, { headers });
    assert.equal(page.status, 200);
    const pageText = await page.text();
    assert.match(pageText, /Uso da/);
    const response = await fetch(`${base}/api/admin/rapidapi-usage`, { headers });
    assert.equal(response.status, 200);
    const usage = await response.json();
    assert.equal(usage.limit, 500);
    assert.equal(usage.monthly.calls, 1);
    assert.equal(usage.monthly.successes, 1);
    assert.equal(usage.monthly.failures, 0);
    assert.equal(usage.monthly.cacheMisses, 1);
    assert.equal(usage.monthly.cacheHits, 1);
    assert.equal(usage.daily.reduce((sum, day) => sum + day.calls, 0), 1);
    assert.ok(usage.monthly.projection > 0);
    assert.equal(usage.monthly.endpoints["/teams"].calls, 1);
    assert.ok(usage.lastCallAt);
    assert.doesNotMatch(JSON.stringify(usage), /fake-secret-for-test|RapidAPI-Key|RAPIDAPI_KEY/i);
    assert.doesNotMatch(pageText, /fake-secret-for-test|RapidAPI-Key|RAPIDAPI_KEY/i);
  } finally {
    server?.close();
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(oldEnv)) value === undefined ? delete process.env[key] : process.env[key] = value;
  }
});

test("contabiliza falha HTTP 429 enviada ao provedor", async () => {
  const oldEnv = { NODE_ENV: process.env.NODE_ENV, RAPIDAPI_KEY: process.env.RAPIDAPI_KEY, RAPIDAPI_HOST: process.env.RAPIDAPI_HOST, ADMIN_PANEL_USER: process.env.ADMIN_PANEL_USER, ADMIN_PANEL_PASSWORD: process.env.ADMIN_PANEL_PASSWORD };
  const originalFetch = globalThis.fetch;
  let server;
  Object.assign(process.env, { NODE_ENV: "test", RAPIDAPI_KEY: "fake-secret-for-test", RAPIDAPI_HOST: "brasileirao-serie-a.p.rapidapi.com", ADMIN_PANEL_USER: "admin-test", ADMIN_PANEL_PASSWORD: "strong-test-password" });
  globalThis.fetch = async (resource, options) => String(resource).startsWith("http://127.0.0.1:")
    ? originalFetch(resource, options)
    : new Response("{}", { status: 429, headers: { "retry-after": "120" } });
  try {
    const { app } = await import(`../server.js?monitor-429=${Date.now()}`);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(`${base}/api/teams`)).status, 429);
    const response = await fetch(`${base}/api/admin/rapidapi-usage`, { headers: { authorization: adminHeader("admin-test", "strong-test-password") } });
    const usage = await response.json();
    assert.equal(usage.monthly.calls, 1);
    assert.equal(usage.monthly.failures, 1);
    assert.equal(usage.monthly.rateLimited, 1);
    assert.equal(usage.monthly.endpoints["/teams"].lastStatus, 429);
  } finally {
    server?.close();
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(oldEnv)) value === undefined ? delete process.env[key] : process.env[key] = value;
  }
});

test("monitor permanece desativado quando não há autenticação configurada", async () => {
  const oldEnv = { NODE_ENV: process.env.NODE_ENV, RAPIDAPI_KEY: process.env.RAPIDAPI_KEY, ADMIN_PANEL_USER: process.env.ADMIN_PANEL_USER, ADMIN_PANEL_PASSWORD: process.env.ADMIN_PANEL_PASSWORD };
  const originalFetch = globalThis.fetch;
  let server;
  process.env.NODE_ENV = "test";
  process.env.RAPIDAPI_KEY = "fake-secret-for-test";
  delete process.env.ADMIN_PANEL_USER;
  delete process.env.ADMIN_PANEL_PASSWORD;
  globalThis.fetch = originalFetch;
  try {
    const { app } = await import(`../server.js?monitor-disabled=${Date.now()}`);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${base}/api/admin/rapidapi-usage`);
    assert.equal(response.status, 503);
    const body = await response.text();
    assert.match(body, /ADMIN_PANEL_USER/);
    assert.doesNotMatch(body, /fake-secret-for-test|RAPIDAPI_KEY/i);
  } finally {
    server?.close();
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(oldEnv)) value === undefined ? delete process.env[key] : process.env[key] = value;
  }
});
