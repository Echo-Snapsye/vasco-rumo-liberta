import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";

test("combina o feed ao vivo e reaproveita o cache do servidor", async () => {
  const env = {
    NODE_ENV: process.env.NODE_ENV,
    RAPIDAPI_KEY: process.env.RAPIDAPI_KEY,
    RAPIDAPI_HOST: process.env.RAPIDAPI_HOST,
  };
  const originalFetch = globalThis.fetch;
  const providerCalls = [];
  let server;

  process.env.NODE_ENV = "test";
  process.env.RAPIDAPI_KEY = "test-key";
  process.env.RAPIDAPI_HOST = "brasileirao-serie-a.p.rapidapi.com";

  globalThis.fetch = async (resource, options) => {
    const url = String(resource);
    if (url.startsWith("http://127.0.0.1:")) return originalFetch(resource, options);
    providerCalls.push(url);
    const parsed = new URL(url);
    let body;
    if (parsed.pathname === "/matches/next") {
      body = { data: [{ id: 4201, status: "scheduled", minute: null, kickoff: new Date(Date.now() + 60 * 60_000).toISOString(), homeTeam: { id: 1, name: "Vasco" }, awayTeam: { id: 2, name: "Santos" }, score: { home: null, away: null } }] };
    } else if (parsed.pathname === "/matches/live") {
      body = { data: [{ id: 4201, status: "live", minute: 22, kickoff: new Date(Date.now() - 22 * 60_000).toISOString(), homeTeam: { id: 1, name: "Vasco" }, awayTeam: { id: 2, name: "Santos" }, score: { home: 1, away: 0 } }] };
    } else if (parsed.pathname === "/matches") {
      body = { data: [] };
    } else {
      throw new Error(`Unexpected provider endpoint: ${parsed.pathname}`);
    }
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const { app } = await import(`../server.js?server-clock-test=${Date.now()}`);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = `http://127.0.0.1:${server.address().port}/api/matches/next`;

    const firstResponse = await globalThis.fetch(url);
    assert.equal(firstResponse.status, 200);
    const first = await firstResponse.json();
    const match = first.data.find(item => item.id === 4201);
    assert.equal(match.status, "live");
    assert.equal(match.minute, 22);
    assert.equal(match.score.home, 1);
    assert.equal(typeof match.clockUpdatedAt, "number");
    assert.equal(first.liveStale, false);
    assert.equal(providerCalls.length, 3);

    const secondResponse = await globalThis.fetch(url);
    assert.equal(secondResponse.status, 200);
    assert.equal(providerCalls.length, 3);
  } finally {
    server?.close();
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
