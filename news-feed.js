import Parser from "rss-parser";

const parser = new Parser({
  customFields: {
    item: ["media:content", "media:thumbnail", "content:encoded"],
  },
});

const VASCO_TERMS = /\bvasco(?: da gama)?\b|\bcruzmaltin[oa]s?\b|gigante da colina|sao januario|colina historica/;
const MARKET_ARRIVAL = /\b(reforco|contratacao|contrata|contratou|contratado|chega ao vasco|acerta com o vasco|assina com o vasco|retorno ao vasco|volta ao vasco|vasco (?:tem )?interesse em|vasco sonda|vasco avalia contratar|vasco busca)\b/;
const MARKET_DEPARTURE = /\b(saida|deixa o vasco|deixara o vasco|vai deixar o vasco|nao segue no vasco|despedida|emprestimo|venda do vasco|de saida|vasco libera|vasco negocia saida)\b/;
const MARKET_RUMOR = /\b(especula|especulado|rumor|sonda|interesse|alvo|avalia|pode contratar|estuda contratar|consulta)\b/;
const MARKET_NEGOTIATION = /\b(negocia|negociacao|negociacoes|proposta|oferta|avanca|acerta|acerto|acertado|perto de|conversas)\b/;
const MARKET_CONFIRMED = /\b(anuncia|anunciou|anunciado|oficializa|oficial|confirmado|confirmada|assinou contrato|contratou)\b/;

export function normalizeNewsText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function isVascoNews(item) {
  const title = normalizeNewsText(item?.title);
  const description = normalizeNewsText(item?.contentSnippet || item?.description || item?.content || item?.["content:encoded"]);
  // Prefer a clear club reference in the headline. When the headline is generic,
  // accept it only if the summary opens with a Vasco reference; a late mention in
  // a long description is too weak to establish relevance.
  if (VASCO_TERMS.test(title)) return true;
  return VASCO_TERMS.test(description.slice(0, 110)) && /^(?:o |a |no |em |vasco )/.test(description);
}

function canonicalNewsUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || !["ge.globo.com", "globoesporte.globo.com"].includes(url.hostname.toLowerCase())) return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid)/i.test(key)) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return null;
  }
}

function safeImageUrl(value, pageUrl = "https://ge.globo.com/") {
  try {
    if (!String(value || "").trim()) return null;
    const url = new URL(String(value).trim(), pageUrl);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function extractRssImage(item) {
  const candidate = item?.enclosure?.url
    || item?.enclosure?.["@_url"]
    || item?.["media:content"]?.url
    || item?.["media:content"]?.["@_url"]
    || item?.["media:thumbnail"]?.url
    || item?.["media:thumbnail"]?.["@_url"];
  return safeImageUrl(candidate, item?.link);
}

export function extractOgImage(html, pageUrl) {
  const metaTags = String(html ?? "").match(/<meta\b[^>]*>/gi) || [];
  for (const tag of metaTags) {
    const attributes = {};
    for (const match of tag.matchAll(/([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      attributes[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
    }
    const property = (attributes.property || attributes.name || "").toLowerCase();
    if (property !== "og:image" && property !== "twitter:image") continue;
    const raw = (attributes.content || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim();
    const image = safeImageUrl(raw, pageUrl);
    if (image) return image;
  }
  return null;
}

const NEWS_CATEGORY_PATTERNS = {
  base: /\b(sub ?\d{2}|categorias? de base|futebol de base|copinha|junior(?:es)?|cria(?:s)? da base|base do vasco|para a base|revelad[oa]s? pelo vasco|revelad[oa]s? pela base)\b/,
  female: /\b(feminino|feminina|futebol feminino|equipe feminina|mulheres)\b/,
  supporters: /\b(torcida|torcedor|torcedora|ingresso|campanha de torcedores|manifestacao da torcida|evento da torcida)\b/,
  market: /\b(reforco|contratacao|contrata|contratou|contratado|transferencia|renovacao|renova|renovou|emprestimo|venda de jogador|saida de jogador|deixa o vasco)\b/,
  negotiation: /\bnegocia(?:cao|coes)?\b.{0,100}\b(atacante|zagueiro|lateral|goleiro|jogador|meia|treinador|tecnico)\b/,
  management: /\b(saf|diretoria|gestao|presidente|conselho|administracao|financeir[oa]s?|balanco|divida|orcamento|institucional|assembleia|eleicao|votacao|decisao judicial)\b/,
  professional: /\b(profissional|time principal|elenco|jogador(?:es)?|treinador|tecnico|comissao tecnica|partidas?|jog(?:o|os|a|am)|rodadas?|brasileirao|campeonatos?|resultados?|desempenho|treinos?|treinamento|escalacao|bastidores|gols?|classicos?|temporada|preparacao|confrontos?|vence|vencer|vitoria|derrota|empata|empate|goleia|classifica|elimina)\b/,
};

export function classifyNewsCategory(title, description = "") {
  const headline = normalizeNewsText(title);
  const summary = normalizeNewsText(description);
  const text = `${headline} ${summary}`.trim();
  if (!text) return null;
  if (NEWS_CATEGORY_PATTERNS.base.test(text)) return "Categorias de base";
  if (NEWS_CATEGORY_PATTERNS.female.test(text)) return "Futebol feminino";
  if (NEWS_CATEGORY_PATTERNS.supporters.test(text)) return "Torcida";
  if (NEWS_CATEGORY_PATTERNS.market.test(text) || NEWS_CATEGORY_PATTERNS.negotiation.test(text)) return "Mercado da bola";
  if (NEWS_CATEGORY_PATTERNS.management.test(text)) return "Gestão";
  if (NEWS_CATEGORY_PATTERNS.professional.test(text)) return "Profissional";
  return null;
}
export function classifyMarket(title, description = "") {
  const text = normalizeNewsText(`${title} ${description}`);
  const arrival = MARKET_ARRIVAL.test(text);
  const departure = MARKET_DEPARTURE.test(text);
  const renewal = /\b(renova|renovacao|renovou|renovar contrato|extensao de contrato|novo contrato)\b/.test(text);
  if (arrival === departure && !renewal) return null;
  const stage = MARKET_RUMOR.test(text)
    ? "Rumor"
    : MARKET_CONFIRMED.test(text)
      ? "Anunciado pela fonte"
      : MARKET_NEGOTIATION.test(text)
        ? "Negociação"
        : "Notícia da fonte";
  return { direction: renewal && !arrival && !departure ? "renewal" : arrival ? "arrival" : "departure", stage };
}
function parsedImage(item) {
  return extractRssImage(item);
}

function rssDescription(item) {
  const raw = String(item?.contentSnippet || item?.description || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (!raw) return "";
  if (raw.length <= 420) return raw;
  return `${raw.slice(0, 417).replace(/\s+\S*$/, "")}…`;
}

export async function parseNewsFeed(xml, now = Date.now()) {
  if (typeof xml !== "string" || !xml.trim() || !/^\s*<\?xml|^\s*<rss\b|^\s*<rdf:RDF\b/i.test(xml)) {
    throw new Error("Feed RSS inválido.");
  }
  const feed = await parser.parseString(xml);
  if (!Array.isArray(feed.items)) throw new Error("Feed RSS sem lista de notícias.");
  const candidates = [];
  for (const item of feed.items) {
    const title = String(item.title || "").trim();
    const url = canonicalNewsUrl(item.link);
    const timestamp = Date.parse(item.isoDate || item.pubDate || "");
    if (!title || !url || !Number.isFinite(timestamp) || !isVascoNews(item)) continue;
    const publishedAt = new Date(timestamp).toISOString();
    const description = item.contentSnippet || item.description || item.content || "";
    const category = classifyNewsCategory(title, description);
    candidates.push({
      id: url,
      title,
      url,
      source: String(item.source?.name || item.source || "ge"),
      publishedAt,
      category,
      description: rssDescription(item),
      imageUrl: parsedImage(item),
      market: classifyMarket(title, description),
      _normalizedTitle: normalizeNewsText(title),
    });
  }
  candidates.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const seenUrls = new Set();
  const seenTitles = new Map();
  const unique = [];
  for (const item of candidates) {
    if (seenUrls.has(item.url)) continue;
    const prior = seenTitles.get(item._normalizedTitle);
    if (prior && Math.abs(Date.parse(prior.publishedAt) - Date.parse(item.publishedAt)) <= 24 * 60 * 60_000) continue;
    seenUrls.add(item.url);
    seenTitles.set(item._normalizedTitle, item);
    const { _normalizedTitle, ...publicItem } = item;
    unique.push(publicItem);
  }
  return {
    title: feed.title || "ge > Vasco",
    fetchedAt: new Date(now).toISOString(),
    data: unique,
  };
}
