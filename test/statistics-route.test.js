import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";

test("rankings são independentes, compartilham chamadas simultâneas e cacheiam 24h", async () => {
  const originalFetch = globalThis.fetch;
  const oldEnv = { nodeEnv: process.env.NODE_ENV, key: process.env.RAPIDAPI_KEY };
  const calls = [];
  let server;
  process.env.NODE_ENV = "test";
  process.env.RAPIDAPI_KEY = "test-key-never-returned";
  globalThis.fetch = async (resource, options) => {
    const url = String(resource);
    if (url.startsWith("http://127.0.0.1:")) return originalFetch(resource, options);
    calls.push(url);
    const parsed = new URL(url);
    if (parsed.pathname === "/stats/top-scorers") {
      await new Promise(resolve => setTimeout(resolve, 15));
      return Response.json({ data: [{ rank: 1, player: { id: 1, name: "Artilheiro", photoUrl: "https://cdn.example/p.png" }, team: { id: 1, name: "Vasco" }, value: 9, stats: { goals: 9 } }], meta: { season: "2026" } });
    }
    if (parsed.pathname === "/stats/top-assists") return Response.json({ data: [{ rank: 1, player: { id: 2, name: "Assistente" }, team: { name: "Vasco" }, value: 7 }], meta: { season: "2026" } });
    if (parsed.pathname === "/teams") return Response.json({ data: [{ id: 1060091761, slug: "vasco-da-gama", name: "Vasco da Gama" }], meta: { season: "2026" } });
    if (parsed.pathname === "/teams/1060091761/squad") return Response.json({ data: [{ id: 3, name: "Atleta", position: "goalkeeper", photoUrl: "https://cdn.example/gk.png" }], meta: { season: "2026" } });
    if (parsed.pathname === "/players/55") return Response.json({ data: { id: 55, name: "Perfil Teste", team: { name: "Vasco" }, stats: { goals: 2 } }, meta: { season: "2026" } });
    throw new Error(`Unexpected provider URL ${parsed.pathname}`);
  };
  try {
    const { app } = await import(`../server.js?statistics-routes=${Date.now()}`);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const status = await (await fetch(`${base}/api/status`)).json();
    assert.equal(status.cache.statisticsHours, 24);
    assert.equal(status.cache.squadHours, 24);
    const [one, concurrent] = await Promise.all([fetch(`${base}/api/statistics/scorers`), fetch(`${base}/api/statistics/scorers`)]);
    assert.equal(one.status, 200);
    assert.equal(concurrent.status, 200);
    assert.equal((await one.json()).meta.season, "2026");
    assert.equal(calls.length, 1);
    assert.match(calls[0], /\/stats\/top-scorers\?season=2026&limit=50$/);

    const assists = await fetch(`${base}/api/statistics/assists`);
    assert.equal(assists.status, 200);
    assert.equal((await assists.json()).data[0].value, 7);
    assert.equal(calls.length, 2);

    const [squadOne, squadConcurrent] = await Promise.all([fetch(`${base}/api/teams/vasco/squad`), fetch(`${base}/api/teams/vasco/squad`)]);
    assert.equal(squadOne.status, 200);
    assert.equal(squadConcurrent.status, 200);
    assert.equal((await squadOne.json()).data[0].name, "Atleta");
    assert.equal(calls.length, 4);

    await Promise.all([fetch(`${base}/api/statistics/scorers`), fetch(`${base}/api/statistics/assists`), fetch(`${base}/api/teams/vasco/squad`)]);
    assert.equal(calls.length, 4);
    const [profileOne, profileConcurrent] = await Promise.all([fetch(`${base}/api/players/55`), fetch(`${base}/api/players/55`)]);
    assert.equal(profileOne.status, 200);
    assert.equal(profileConcurrent.status, 200);
    assert.equal((await profileOne.json()).data.name, "Perfil Teste");
    assert.equal(calls.length, 5);
    const profilePage = await fetch(`${base}/jogadores/55`);
    assert.equal(profilePage.status, 200);
    assert.match(await profilePage.text(), /player-profile-view/);
    const invalidProfile = await fetch(`${base}/api/players/not-a-number`);
    assert.equal(invalidProfile.status, 400);
    assert.equal(calls.length, 5);
    const unknown = await fetch(`${base}/api/statistics/unlisted`);
    assert.equal(unknown.status, 404);
    assert.equal(calls.length, 5);
    assert.doesNotMatch(JSON.stringify(calls), /test-key|rapidapi-key/i);
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    globalThis.fetch = originalFetch;
    if (oldEnv.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldEnv.nodeEnv;
    if (oldEnv.key === undefined) delete process.env.RAPIDAPI_KEY;
    else process.env.RAPIDAPI_KEY = oldEnv.key;
  }
});
