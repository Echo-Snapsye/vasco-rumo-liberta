import express from "express";

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.DADOS_FUTEBOL_KEY;
const API_BASE = (process.env.DADOS_FUTEBOL_BASE_URL || "https://api.dadosfutebol.com.br/v1").replace(/\/$/, "");
const SEASON = process.env.BRASILEIRAO_SEASON || "2026";
const TIMEZONE = "America/Sao_Paulo";

app.use(express.static("public"));
app.use(express.json());

const cache = new Map();
const inFlight = new Map();
const CACHE_MS = 5 * 60_000;

// Reaproveita a mesma consulta se duas abas/rotas pedirem o dado ao mesmo tempo.
function cached(key, fn, ttl = CACHE_MS) {
  const item = cache.get(key);
  if (item && Date.now() - item.at < ttl) return Promise.resolve(item.value);
  if (inFlight.has(key)) return inFlight.get(key);
  const promise = fn().then(value => {
    cache.set(key, { at: Date.now(), value });
    return value;
  }).finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

async function api(path) {
  if (!API_KEY) throw new Error("Chave ausente. Configure DADOS_FUTEBOL_KEY nas variáveis de ambiente do Render.");
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${API_KEY}`, Accept: "application/json" }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = body?.message || body?.error || `HTTP ${response.status}`;
    throw new Error(`Dados Futebol: ${detail}`);
  }
  if (body?.error) throw new Error(typeof body.error === "string" ? body.error : JSON.stringify(body.error));
  return body?.data ?? body;
}

function unwrapList(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.campeonatos)) return value.campeonatos;
  if (Array.isArray(value?.classificacao)) return value.classificacao;
  if (Array.isArray(value?.partidas)) return value.partidas;
  return [];
}

async function findBrasileirao() {
  return cached("competition", async () => {
    const competitions = unwrapList(await api("/campeonatos"));
    const found = competitions.find(item => {
      const name = String(item.nome || item.name || "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
      const season = String(item.temporada ?? item.season ?? "");
      return (name.includes("brasileirao") || name.includes("brasileiro serie a")) && season.includes(SEASON);
    }) || competitions.find(item => {
      const name = String(item.nome || item.name || "").toLowerCase();
      return name.includes("serie a") && (String(item.temporada ?? item.season ?? "").includes(SEASON));
    });
    if (!found?.id) throw new Error(`Não encontrei o Brasileirão Série A ${SEASON} na lista da API.`);
    return found;
  }, 6 * 60 * 60_000);
}

app.get("/api/status", (_req, res) => res.json({
  configured: Boolean(API_KEY),
  provider: "Dados Futebol",
  season: SEASON,
  competition: "Brasileirão Série A"
}));

app.get("/api/standings", async (_req, res) => {
  try {
    const competition = await findBrasileirao();
    const data = await cached("standings", () => api(`/campeonatos/${encodeURIComponent(competition.id)}/tabela`), 5 * 60_000);
    res.json({ competition, data });
  } catch (error) {
    console.error("Falha na classificação:", error.message);
    res.status(503).json({ error: error.message });
  }
});

app.get("/api/fixtures", async (req, res) => {
  try {
    const competition = await findBrasileirao();
    const date = req.query.date || new Intl.DateTimeFormat("en-CA", {
      timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit"
    }).format(new Date());
    const data = await cached(`fixtures:${date}`, () =>
      api(`/campeonatos/${encodeURIComponent(competition.id)}/partidas?data=${encodeURIComponent(date)}&timezone=${encodeURIComponent(TIMEZONE)}`), 2 * 60_000
    );
    res.json(data);
  } catch (error) {
    console.error("Falha nos jogos:", error.message);
    res.status(503).json({ error: error.message });
  }
});

app.get("/api/live", async (_req, res) => {
  try {
    const data = await cached("live", () => api("/partidas/ao-vivo"));
    res.json(data);
  } catch (error) {
    res.status(503).json({ error: error.message });
  }
});

app.listen(PORT, () => console.log(`Vasco Live novo iniciado na porta ${PORT}`));
