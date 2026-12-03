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

export function classifyNewsCategory(value) {
  const text = normalizeNewsText(value);
  if (/\b(mercado|contratacao|reforco|negocia|transferencia)\b/.test(text)) return "Mercado";
  if (/\b(sub ?\d{2}|base|copinha|junior|juniores)\b/.test(text)) return "Base";
  if (/\b(feminino|feminina|mulheres)\b/.test(text)) return "Feminino";
  if (/\b(torcida|torcedor|torcedora|ingressos|sao januario)\b/.test(text)) return "Torcida";
  if (/\b(saf|diretoria|gestao|presidente|conselho|administracao)\b/.test(text)) return "Gestão";
  return "Profissional";
}

export function classifyMarket(title) {
  const text = normalizeNewsText(title);
  const arrival = MARKET_ARRIVAL.test(text);
  const departure = MARKET_DEPARTURE.test(text);
  if (arrival === departure) return null;
  const stage = MARKET_RUMOR.test(text)
    ? "Rumor"
    : MARKET_CONFIRMED.test(text)
      ? "Anunciado pela fonte"
      : MARKET_NEGOTIATION.test(text)
        ? "Negociação"
        : "Notícia da fonte";
  return { direction: arrival ? "arrival" : "departure", stage };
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
    const category = classifyNewsCategory(`${title} ${item.contentSnippet || ""}`);
    candidates.push({
      id: url,
      title,
      url,
      source: String(item.source?.name || item.source || "ge"),
      publishedAt,
      category,
      description: rssDescription(item),
      imageUrl: parsedImage(item),
      market: classifyMarket(title),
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
