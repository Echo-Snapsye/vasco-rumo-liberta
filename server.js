import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractOgImage, parseNewsFeed } from "./news-feed.js";

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const SEASON = process.env.BRASILEIRAO_SEASON || "2026";
const RAPIDAPI_KEY = process.env.RAPIDAPI_KEY;
const RAPIDAPI_HOST = process.env.RAPIDAPI_HOST || "brasileirao-serie-a.p.rapidapi.com";
const API_BASE = `https://${RAPIDAPI_HOST}`;
const TIMEZONE = "America/Sao_Paulo";
const NEWS_FEED_URL = "https://pox.globo.com/rss/ge/futebol/times/vasco";
const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
const MATCH_PAGE_SIZE = 100;

const cache = new Map();
const inFlight = new Map();
const cacheTtl = {
  standings: 6 * 60 * 60_000,
  teams: 24 * 60 * 60_000,
  next: 6 * 60 * 60_000,
  recent: 12 * 60 * 60_000,
  lineup: 10 * 60_000,
  // This single feed covers every live fixture; ten minutes limits monthly use.
  live: 10 * 60_000,
  news: 15 * 60_000,
  statistics: 24 * 60 * 60_000,
  squad: 24 * 60 * 60_000,
};
const STATISTICS_SEASON = "2026";
const PLAYER_STAT_ENDPOINTS = Object.freeze({
  scorers: "top-scorers",
  assists: "top-assists",
  xg: "expected-goals",
  xa: "expected-assists",
  shots: "shots",
  keyPasses: "key-passes",
  tackles: "tackles",
  saves: "saves",
  cards: "cards",
});
let rateLimitedUntil = 0;
let rateLimitBackoff = 60_000;
let lastManualRefresh = 0;

class ProviderError extends Error {
  constructor(status, retryAfterMs = 0) {
    super("Falha ao consultar a API de futebol.");
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

function safeErrorMessage(error) {
  if (error?.name === "NewsSourceError") return "O feed de notícias do ge está indisponível. Tente novamente mais tarde.";
  if (error?.status === 429) return "A RapidAPI limitou as consultas. Os dados em cache continuam disponíveis; tente novamente mais tarde.";
  if (error?.status === 401 || error?.status === 403) return "A API recusou a credencial ou o plano atual. Confira RAPIDAPI_KEY e a assinatura no Render.";
  if (error?.status === 503 && !RAPIDAPI_KEY) return "API não configurada no servidor. Defina RAPIDAPI_KEY nas variáveis de ambiente.";
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return "A API demorou para responder. Tente novamente mais tarde.";
  return "Não foi possível carregar os dados do Brasileirão agora. Tente novamente mais tarde.";
}

function retryAfter(response) {
  const value = response.headers.get("retry-after");
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
}

async function providerGet(endpoint) {
  if (!RAPIDAPI_KEY) throw new ProviderError(503);
  if (Date.now() < rateLimitedUntil) throw new ProviderError(429, rateLimitedUntil - Date.now());

  let response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      headers: {
        "X-RapidAPI-Key": RAPIDAPI_KEY,
        "X-RapidAPI-Host": RAPIDAPI_HOST,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(12_000),
    });
  } catch (error) {
    if (error?.name === "TimeoutError" || error?.name === "AbortError") throw error;
    throw new ProviderError(502);
  }

  if (response.status === 429) {
    const wait = Math.max(retryAfter(response), rateLimitBackoff);
    rateLimitedUntil = Date.now() + wait;
    rateLimitBackoff = Math.min(rateLimitBackoff * 2, 30 * 60_000);
    throw new ProviderError(429, wait);
  }
  if (!response.ok) throw new ProviderError(response.status);

  let body;
  try { body = await response.json(); }
  catch { throw new ProviderError(502); }
  if (body?.error) throw new ProviderError(502);
  rateLimitBackoff = 60_000;
  return body;
}

function hasFresh(entry) {
  return entry && entry.expiresAt > Date.now();
}

async function cached(key, loader, ttl = cacheTtl[key], { force = false } = {}) {
  const old = cache.get(key);
  if (!force && hasFresh(old)) return { body: old.body, stale: false, cachedAt: old.cachedAt };
  if (inFlight.has(key)) return inFlight.get(key);

  const pending = (async () => {
    try {
      const body = await loader();
      const ttlMs = typeof ttl === "function" ? ttl(body) : ttl;
      const entry = { body, cachedAt: Date.now(), expiresAt: Date.now() + ttlMs };
      cache.set(key, entry);
      return { body, stale: false, cachedAt: entry.cachedAt };
    } catch (error) {
      if (old) return { body: old.body, stale: true, cachedAt: old.cachedAt, warning: safeErrorMessage(error) };
      throw error;
    } finally {
      inFlight.delete(key);
    }
  })();
  inFlight.set(key, pending);
  return pending;
}

function seasonQuery(extra = {}) {
  const params = new URLSearchParams({ season: SEASON, ...extra });
  return `?${params.toString()}`;
}

function dataArray(body) {
  return Array.isArray(body?.data) ? body.data : [];
}

function inMatchWindow() {
  const matches = dataArray(cache.get("next")?.body);
  const now = Date.now();
  return matches.some(match => {
    const time = matchKickoff(match);
    return match?.status === "live" || match?.status === "halftime" || (Number.isFinite(time) && time >= now - 6 * 60 * 60_000 && time <= now + 24 * 60 * 60_000);
  });
}

function nextCacheDuration(body) {
  const now = Date.now();
  const matches = dataArray(body);
  const near = matches.some(match => {
    const time = matchKickoff(match);
    return match?.status === "live" || match?.status === "halftime" || (Number.isFinite(time) && time >= now - 6 * 60 * 60_000 && time <= now + 24 * 60 * 60_000);
  });
  return near ? 15 * 60_000 : cacheTtl.next;
}

async function loadStandings(force = false) {
  if (!hasFresh(cache.get("next")) || force) await loadNext(force);
  const ttl = inMatchWindow() ? 15 * 60_000 : cacheTtl.standings;
  return cached("standings", () => providerGet(`/standings${seasonQuery()}`), ttl, { force });
}

async function loadTeams(force = false) {
  return cached("teams", () => providerGet(`/teams${seasonQuery()}`), cacheTtl.teams, { force });
}

async function loadPlayerRanking(key) {
  const endpoint = PLAYER_STAT_ENDPOINTS[key];
  if (!endpoint) throw new ProviderError(404);
  return cached(`statistics:${STATISTICS_SEASON}:${key}`, () => providerGet(`/stats/${endpoint}?season=${STATISTICS_SEASON}&limit=50`), cacheTtl.statistics);
}

async function loadVascoSquad() {
  return cached(`squad:vasco:${STATISTICS_SEASON}`, async () => {
    const teamsResult = await loadTeams();
    const teams = dataArray(teamsResult.body);
    const vasco = teams.find(team => team?.slug === "vasco-da-gama");
    if (!vasco?.id) throw new ProviderError(502);
    return providerGet(`/teams/${encodeURIComponent(vasco.id)}/squad?season=${STATISTICS_SEASON}`);
  }, cacheTtl.squad);
}

class NewsSourceError extends Error {
  constructor() {
    super("Falha ao consultar o feed público de notícias.");
    this.name = "NewsSourceError";
  }
}

async function loadOpenGraphImage(articleUrl) {
  let url;
  try { url = new URL(articleUrl); } catch { return null; }
  if (url.protocol !== "https:" || url.hostname !== "ge.globo.com") return null;
  try {
    const result = await cached(`news-og:${url.href}`, async () => {
      const response = await fetch(url, {
        headers: { Accept: "text/html", "User-Agent": "VascoRumoNoticias/1.0" },
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok || !String(response.headers.get("content-type") || "").includes("text/html")) return { imageUrl: null };
      const contentLength = Number(response.headers.get("content-length"));
      if (Number.isFinite(contentLength) && contentLength > 2_000_000) return { imageUrl: null };
      const html = await response.text();
      if (html.length > 2_000_000) return { imageUrl: null };
      return { imageUrl: extractOgImage(html, url.href) };
    }, 24 * 60 * 60_000);
    return result.body.imageUrl || null;
  } catch {
    // A card stays available with its neutral image placeholder if metadata fails.
    return null;
  }
}

async function loadNews() {
  return cached("news", async () => {
    let response;
    try {
      response = await fetch(NEWS_FEED_URL, {
        headers: { Accept: "application/rss+xml, application/xml, text/xml", "User-Agent": "VascoRumoNoticias/1.0" },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new NewsSourceError();
    }
    if (!response.ok || !String(response.headers.get("content-type") || "").match(/xml|rss/i)) throw new NewsSourceError();

    let parsed;
    try { parsed = await parseNewsFeed(await response.text()); }
    catch { throw new NewsSourceError(); }

    const featured = parsed.data.slice(0, 5);
    const images = await Promise.all(featured.map(async item => [item.id, item.imageUrl || await loadOpenGraphImage(item.url)]));
    const imageById = new Map(images);
    const data = parsed.data.map(item => ({ ...item, imageUrl: imageById.get(item.id) || item.imageUrl || null }));
    return { source: "ge", sourceLabel: "ge", fetchedAt: parsed.fetchedAt, data };
  }, cacheTtl.news);
}

async function loadNext(force = false) {
  const result = await cached("next", () => providerGet(`/matches/next${seasonQuery()}`), nextCacheDuration, { force });
  return result;
}

function localDate(offsetDays = 0) {
  const date = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

async function loadRecent(force = false) {
  // O arquivo de resultados não precisa acompanhar os segundos do ao vivo;
  // partidas atuais seguem sendo sincronizadas pelo cache curto de /matches/next e /matches/live.
  return cached("recent", async () => {
    const queryForPage = page => seasonQuery({ status: "finished", limit: String(MATCH_PAGE_SIZE), page: String(page) });
    const first = await providerGet(`/matches${queryForPage(1)}`);
    const rows = dataArray(first);
    const total = Number(first?.meta?.total);
    const totalPages = Number.isFinite(total) && total >= 0
      ? Math.max(1, Math.ceil(total / MATCH_PAGE_SIZE))
      : null;

    if (totalPages && totalPages > 20) throw new ProviderError(502);
    for (let page = 2; totalPages ? page <= totalPages : rows.length >= MATCH_PAGE_SIZE; page += 1) {
      if (page > 20) throw new ProviderError(502);
      const next = await providerGet(`/matches${queryForPage(page)}`);
      const nextRows = dataArray(next);
      rows.push(...nextRows);
      if (!totalPages && nextRows.length < MATCH_PAGE_SIZE) break;
    }

    if (totalPages && rows.length < total) throw new ProviderError(502);
    const unique = new Map();
    for (const match of rows) {
      if (match?.status !== "finished" || String(match?.season) !== String(SEASON) || match?.id == null) continue;
      unique.set(String(match.id), match);
    }
    const data = [...unique.values()].sort((a, b) => {
      const firstKickoff = matchKickoff(a), secondKickoff = matchKickoff(b);
      if (!Number.isFinite(firstKickoff)) return Number.isFinite(secondKickoff) ? 1 : 0;
      if (!Number.isFinite(secondKickoff)) return -1;
      return secondKickoff - firstKickoff;
    });
    return { ...first, data, meta: { ...first?.meta, season: SEASON, total: data.length } };
  }, cacheTtl.recent, { force });
}

function matchKickoff(match) {
  const time = Date.parse(match?.kickoff || "");
  return Number.isFinite(time) ? time : NaN;
}

async function loadLiveIfNearKickoff(nextPayload) {
  const matches = dataArray(nextPayload?.body);
  const now = Date.now();
  const near = matches.some(match => {
    const kickoff = matchKickoff(match);
    return match?.status === "live" || match?.status === "halftime" || (Number.isFinite(kickoff) && kickoff >= now - 3 * 60 * 60_000 && kickoff <= now + 3 * 60 * 60_000);
  });
  if (!near) return { body: { data: [], meta: { season: SEASON } }, stale: false, cachedAt: Date.now() };
  return cached("live", () => providerGet(`/matches/live${seasonQuery()}`), cacheTtl.live);
}

function replyResource(res, result) {
  res.set("Cache-Control", "no-store");
  res.json({ ...result.body, stale: result.stale, updatedAt: result.cachedAt, warning: result.warning || null });
}

function routeError(res, error) {
  const status = error?.status === 429 ? 429 : error?.status === 401 || error?.status === 403 ? 502 : 503;
  res.set("Cache-Control", "no-store");
  res.status(status).json({ error: safeErrorMessage(error), retryAfterSeconds: error?.retryAfterMs ? Math.ceil(error.retryAfterMs / 1000) : null });
}

app.disable("x-powered-by");
app.use(express.static(PUBLIC_DIR, { maxAge: "1h", etag: true }));
app.use(express.json({ limit: "16kb" }));

app.get(/^\/noticias\/[a-z0-9-]{1,80}\/?$/i, (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.get(/^\/jogadores\/\d{1,15}\/?$/i, (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/status", (_req, res) => res.json({
  ok: true,
  configured: Boolean(RAPIDAPI_KEY),
  provider: "RapidAPI • Brasileirão Série A",
  season: SEASON,
  timezone: TIMEZONE,
  cache: { standingsMinutes: cacheTtl.standings / 60_000, fixturesMinutes: cacheTtl.next / 60_000, newsMinutes: cacheTtl.news / 60_000, statisticsHours: cacheTtl.statistics / 3_600_000, squadHours: cacheTtl.squad / 3_600_000 },
}));

app.get("/api/standings", async (_req, res) => {
  try { replyResource(res, await loadStandings()); }
  catch (error) { routeError(res, error); }
});

app.get("/api/teams", async (_req, res) => {
  try { replyResource(res, await loadTeams()); }
  catch (error) { routeError(res, error); }
});

app.get("/api/statistics/:ranking", async (req, res) => {
  if (!Object.hasOwn(PLAYER_STAT_ENDPOINTS, req.params.ranking)) {
    res.status(404).json({ error: "Ranking de estatísticas não encontrado." });
    return;
  }
  try { replyResource(res, await loadPlayerRanking(req.params.ranking)); }
  catch (error) { routeError(res, error); }
});

app.get("/api/players/:id", async (req, res) => {
  const id = String(req.params.id || "");
  if (!/^\d{1,15}$/.test(id)) {
    res.status(400).json({ error: "Identificador de jogador inválido." });
    return;
  }
  try {
    const result = await cached(`player:2026:${id}`, () => providerGet(`/players/${encodeURIComponent(id)}?season=${STATISTICS_SEASON}`), cacheTtl.statistics);
    replyResource(res, result);
  } catch (error) {
    if (error?.status === 404) {
      res.set("Cache-Control", "no-store");
      res.status(404).json({ error: "O perfil deste jogador não está disponível na API para a temporada 2026." });
      return;
    }
    routeError(res, error);
  }
});

app.get("/api/teams/vasco/squad", async (_req, res) => {
  try { replyResource(res, await loadVascoSquad()); }
  catch (error) { routeError(res, error); }
});

app.get("/api/matches/next", async (_req, res) => {
  try {
    const next = await loadNext();
    const [liveAttempt, recentAttempt] = await Promise.allSettled([loadLiveIfNearKickoff(next), loadRecent()]);
    const live = liveAttempt.status === "fulfilled" ? liveAttempt.value : {
      body: { data: [] }, stale: true, cachedAt: Date.now(), warning: safeErrorMessage(liveAttempt.reason),
    };
    const recent = recentAttempt.status === "fulfilled" ? recentAttempt.value : {
      body: { data: [] }, stale: true, cachedAt: Date.now(), warning: safeErrorMessage(recentAttempt.reason),
    };
    const merged = new Map();
    for (const match of dataArray(next.body)) {
      merged.set(String(match.id), { ...match, clockUpdatedAt: next.cachedAt });
    }
    for (const match of dataArray(live.body)) {
      merged.set(String(match.id), { ...match, clockUpdatedAt: live.cachedAt });
    }
    for (const match of dataArray(recent.body)) {
      if (match.status === "finished" && merged.has(String(match.id))) {
        merged.set(String(match.id), { ...match, clockUpdatedAt: recent.cachedAt });
      }
    }
    replyResource(res, {
      ...next,
      stale: next.stale || live.stale || recent.stale,
      cachedAt: Math.max(next.cachedAt, live.cachedAt, recent.cachedAt),
      warning: live.warning || recent.warning || next.warning,
      body: {
        ...next.body,
        data: [...merged.values()].sort((a, b) => matchKickoff(a) - matchKickoff(b)),
        liveUpdatedAt: live.cachedAt,
        liveStale: live.stale,
        recentUpdatedAt: recent.cachedAt,
        warning: live.warning || recent.warning || next.warning,
      },
    });
  } catch (error) { routeError(res, error); }
});

app.get("/api/matches/recent", async (_req, res) => {
  try {
    const result = await loadRecent();
    replyResource(res, result);
  } catch (error) { routeError(res, error); }
});

app.get("/api/matches/:id/lineup", async (req, res) => {
  const id = String(req.params.id || "");
  if (!/^\d{1,15}$/.test(id)) {
    res.status(400).json({ error: "Identificador de partida inválido." });
    return;
  }
  try {
    const result = await cached(`lineup:${id}`, () => providerGet(`/matches/${encodeURIComponent(id)}`), body => {
      const status = body?.data?.status;
      if (status === "finished" || status === "cancelled") return 24 * 60 * 60_000;
      if (status === "live" || status === "halftime") return 2 * 60_000;
      return cacheTtl.lineup;
    });
    replyResource(res, result);
  } catch (error) {
    if (error?.status === 404) {
      res.set("Cache-Control", "no-store");
      res.status(404).json({ error: "Os detalhes desta partida ainda não estão disponíveis na API." });
      return;
    }
    routeError(res, error);
  }
});

app.get("/api/news", async (_req, res) => {
  try {
    const result = await loadNews();
    res.set("Cache-Control", "no-store");
    res.json({ ...result.body, stale: result.stale, updatedAt: result.cachedAt, warning: result.warning || null });
  } catch (error) {
    res.set("Cache-Control", "no-store");
    res.status(503).json({ error: safeErrorMessage(error) });
  }
});

app.get("/api/scenarios", async (_req, res) => {
  try {
    const [standings, next] = await Promise.all([loadStandings(), loadNext()]);
    res.set("Cache-Control", "no-store");
    res.json({ standings: standings.body, matches: next.body, stale: standings.stale || next.stale, warning: standings.warning || next.warning || null, updatedAt: Math.min(standings.cachedAt, next.cachedAt) });
  } catch (error) { routeError(res, error); }
});

app.post("/api/refresh", async (_req, res) => {
  const now = Date.now();
  if (now - lastManualRefresh < 60_000) {
    res.status(429).json({ error: "A atualização manual foi limitada para proteger a cota da API. Aguarde um minuto." });
    return;
  }
  lastManualRefresh = now;
  try {
    const [standings, next, recent] = await Promise.all([
      loadStandings(true), loadNext(true), loadRecent(true),
    ]);
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, updatedAt: Date.now(), stale: standings.stale || next.stale || recent.stale });
  } catch (error) { routeError(res, error); }
});

app.use("/api", (_req, res) => res.status(404).json({ error: "Rota de dados não encontrada." }));

if (process.env.NODE_ENV !== "test") {
  app.listen(PORT, () => console.log(`Vasco: Rumo à Libertadores ativo na porta ${PORT}`));
}

export { app };
