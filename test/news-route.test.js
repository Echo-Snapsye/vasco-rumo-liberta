import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";

const xml = `<?xml version="1.0"?><rss version="2.0"><channel><title>ge Vasco</title>
<item><title>Vasco negocia contratação de reforço</title><link>https://ge.globo.com/futebol/times/vasco/noticia/reforco.ghtml</link><pubDate>Wed, 02 Dec 2026 21:34:44 -0000</pubDate><description>O Vasco avança em negociação.</description></item>
<item><title>Copinha define horários da rodada</title><link>https://ge.globo.com/futebol/times/vasco/noticia/copinha.ghtml</link><pubDate>Wed, 02 Dec 2026 20:00:00 -0000</pubDate><description>Confira os horários.</description></item>
</channel></rss>`;

test("rota lazy de notícias compartilha feed, cacheia 15 min e não chama RapidAPI", async () => {
  const oldEnv = process.env.NODE_ENV;
  const originalFetch = globalThis.fetch;
  const calls = [];
  let server;
  process.env.NODE_ENV = "test";
  delete process.env.RAPIDAPI_KEY;
  globalThis.fetch = async (resource, options) => {
    const url = String(resource);
    if (url.startsWith("http://127.0.0.1:")) return originalFetch(resource, options);
    calls.push(url);
    if (url === "https://pox.globo.com/rss/ge/futebol/times/vasco") {
      await new Promise(resolve => setTimeout(resolve, 20));
      return new Response(xml, { status: 200, headers: { "content-type": "application/xml; charset=UTF-8" } });
    }
    if (url === "https://ge.globo.com/futebol/times/vasco/noticia/reforco.ghtml") {
      return new Response(`<html><meta property="og:image" content="https://s2-ge.glbimg.com/vasco.jpg"></html>`, { status: 200, headers: { "content-type": "text/html" } });
    }
    throw new Error(`Unexpected outbound request ${url}`);
  };
  try {
    const { app } = await import(`../server.js?news-route-test=${Date.now()}`);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = `http://127.0.0.1:${server.address().port}/api/news`;
    const [firstResponse, concurrentResponse] = await Promise.all([globalThis.fetch(url), globalThis.fetch(url)]);
    assert.equal(firstResponse.status, 200);
    assert.equal(concurrentResponse.status, 200);
    const first = await firstResponse.json();
    assert.equal(first.source, "ge");
    assert.equal(first.data.length, 1);
    assert.equal(first.data[0].imageUrl, "https://s2-ge.glbimg.com/vasco.jpg");
    assert.equal(first.stale, false);
    assert.equal(first.warning, null);
    assert.equal(calls.length, 2);
    assert.equal(calls.some(call => call.includes("rapidapi")), false);
    const cached = await globalThis.fetch(url);
    const cachedResult = await cached.json();
    assert.equal(cachedResult.updatedAt, first.updatedAt);
    assert.equal(calls.length, 2);
  } finally {
    server?.close();
    globalThis.fetch = originalFetch;
    if (oldEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldEnv;
  }
});

test("falha do RSS retorna mensagem segura e termina sem carregamento infinito", async () => {
  const oldEnv = process.env.NODE_ENV;
  const originalFetch = globalThis.fetch;
  let server;
  process.env.NODE_ENV = "test";
  globalThis.fetch = async (resource, options) => {
    const url = String(resource);
    if (url.startsWith("http://127.0.0.1:")) return originalFetch(resource, options);
    return new Response("unavailable", { status: 503, headers: { "content-type": "text/plain" } });
  };
  try {
    const { app } = await import(`../server.js?news-failure-test=${Date.now()}`);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const response = await globalThis.fetch(`http://127.0.0.1:${server.address().port}/api/news`);
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.match(body.error, /feed de notícias do ge está indisponível/i);
    assert.doesNotMatch(JSON.stringify(body), /RAPIDAPI_KEY|RapidAPI-Key/);
  } finally {
    server?.close();
    globalThis.fetch = originalFetch;
    if (oldEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldEnv;
  }
});

test("URL individual pode ser aberta e atualizada diretamente no servidor", async () => {
  const oldEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "test";
  const { app } = await import(`../server.js?news-permalink-route-test=${Date.now()}`);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const response = await fetch(`http://127.0.0.1:${server.address().port}/noticias/vasco-noticia-abc123`);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /text\/html/);
    assert.match(html, /news-article-view/);
    assert.match(html, /by ecko/);
  } finally {
    await new Promise(resolve => server.close(resolve));
    if (oldEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldEnv;
  }
});
