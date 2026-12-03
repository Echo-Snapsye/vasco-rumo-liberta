import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";

test("rota consulta GET /matches/:id, compartilha requisição e reutiliza cache", async () => {
  const env = { NODE_ENV: process.env.NODE_ENV, RAPIDAPI_KEY: process.env.RAPIDAPI_KEY, RAPIDAPI_HOST: process.env.RAPIDAPI_HOST };
  const originalFetch = globalThis.fetch;
  const providerCalls = [];
  let server;
  process.env.NODE_ENV = "test";
  process.env.RAPIDAPI_KEY = "test-key-never-returned";
  process.env.RAPIDAPI_HOST = "brasileirao-serie-a.p.rapidapi.com";
  globalThis.fetch = async (resource, options) => {
    const url = String(resource);
    if (url.startsWith("http://127.0.0.1:")) return originalFetch(resource, options);
    providerCalls.push({ url, key: options.headers["X-RapidAPI-Key"] });
    await new Promise(resolve => setTimeout(resolve, 15));
    return new Response(JSON.stringify({ data: {
      id: 12345, status: "scheduled", homeTeam: { name: "Vasco" }, awayTeam: { name: "Santos" },
      lineups: { home: { formation: "4-2-3-1", starting: [{ player: { name: "Goleiro" }, shirtNumber: 1, position: "GK" }], bench: [] }, away: { formation: null, starting: [], bench: [] } },
    } }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const { app } = await import(`../server.js?lineup-route-test=${Date.now()}`);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = `http://127.0.0.1:${server.address().port}/api/matches/12345/lineup`;
    const [firstResponse, concurrentResponse] = await Promise.all([globalThis.fetch(url), globalThis.fetch(url)]);
    assert.equal(firstResponse.status, 200);
    assert.equal(concurrentResponse.status, 200);
    const first = await firstResponse.json();
    assert.equal(first.data.lineups.home.formation, "4-2-3-1");
    assert.equal(first.stale, false);
    assert.equal(typeof first.updatedAt, "number");
    assert.equal(providerCalls.length, 1);
    assert.equal(new URL(providerCalls[0].url).pathname, "/matches/12345");
    assert.equal(providerCalls[0].key, "test-key-never-returned");
    assert.doesNotMatch(JSON.stringify(first), /test-key-never-returned/);
    const reopened = await globalThis.fetch(url);
    assert.equal(reopened.status, 200);
    assert.equal(providerCalls.length, 1);

    const invalid = await globalThis.fetch(`http://127.0.0.1:${server.address().port}/api/matches/not-an-id/lineup`);
    assert.equal(invalid.status, 400);
    assert.equal(providerCalls.length, 1);
  } finally {
    server?.close();
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
