import Parser from "rss-parser";

const parser = new Parser({
  customFields: {
    item: ["media:content", "media:thumbnail", "content:encoded"],
  },
});

const VASCO_TERMS = /\bvasco(?: da gama)?\b|\bcruzmaltin[oa]s?\b|gigante da colina|sao januario|colina historica/;
const MARKET_RUMOR = /\b(especula|especulado|rumor|sonda|interesse|alvo|avalia|pode contratar|estuda contratar|consulta|deve deixar|pode deixar|tende a deixar)\b/;
const MARKET_NEGOTIATION = /\b(negocia|negociacao|negociacoes|proposta|oferta|avanca|acerta|acerto|acertado|perto de|conversas)\b/;
const MARKET_CONFIRMED = /\b(anuncia|anunciou|anunciado|oficializa|oficial|confirma|confirmou|confirmado|confirmada|assinou contrato|pre contrato assinado|foi emprestado|renovou contrato|contratou)\b/;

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
  if (!title && !description) return false;

  const titleIsVascoFixture = /\b[a-z]+(?: [a-z]+){0,2} x vasco\b|\bvasco x [a-z]+\b/.test(title);
  const teamPath = String(item?.link || "").match(/\/futebol\/times\/([^/]+)\//i);
  if (teamPath && teamPath[1].toLowerCase() !== "vasco"
    && !titleIsVascoFixture
    && !hasSpecificMarketSubject(title)) return false;

  const lateralSafDenial = /\b(?:nega|negou|descarta)\b.{0,35}\b(?:relacao|envolvimento)\b.{0,45}\b(?:saf do vasco|vasco)\b/;
  if (lateralSafDenial.test(title) && !hasSpecificMarketSubject(title)) return false;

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
  base: /\b(?:sub ?\d{2}|categorias? de base|futebol de base|base do vasco|juniores|copinha|categorias de formacao|formacao do vasco|revelad[oa]s? nas categorias de base)\b/,
  female: /\b(?:futebol feminino|equipe feminina|time feminino|elenco feminino|vasco feminino|jogadoras? do vasco|competicao feminina)\b/,
  supporters: /^(?:torcida|torcedores|torcida organizada|vascainos)\b.*\b(?:campanha|protesta|protestam|recebe|recepciona|apoia|apoiam|caravana|manifestacao|esgota ingressos|organiza|promove|arrecada|homenageia)\b|\btorcida organizada do vasco\b.*\b(?:campanha|protesta|recebe|apoia|caravana|manifestacao|organiza|promove)\b|\btorcedores do vasco\b.*\b(?:campanha|protestam|recebem|apoiam|caravana|manifestacao|organizam|promovem)\b/,
  finance: /\b(?:administrador judicial|salarios?|folha salarial|aumento salarial|balanco|divida|orcamento|financas?|financeir[oa]s?|financiamento|emprestimo de ate r|r \d{1,}|milhoes? de reais|gastar|investimentos?|cofres)\b/,
  personalLegal: /\b(?:prisao|preso|assassinato|faccoes?|policia civil|investigacao criminal|organizacao criminosa|trafico de drogas|lavagem de dinheiro|ordem de morte)\b/,
  management: /\b(?:saf|diretoria|presidencia|presidente|conselho(?: deliberativo)?|gestao|administracao|assembleia|eleicao|votacao|institucional)\b/,
  market: /\b(?:contratacao|contratacoes|contrata|contratou|contratado|reforco|reforcos|transferencia|renovacao|renova|renovou|emprestimo|empresta|emprestado|venda|vende|proposta|sondagem|sonda|interesse|negocia|negociacao|negociacoes|acerta|acerto|anuncia|anunciou|oficializa|confirma|confirmou|deixa|deixara|saida|nao joga mais|nao deve permanecer|nao permanece|nao permanecera|deve deixar|pode deixar|nao segue|fora dos planos|de saida|retorno|volta ao vasco|aguardado no vasco|monitora)\b/,
  professionalStrong: /\b(?:partidas?|jogos?|resultados?|escalacao|desfalques?|lesoes?|lesionado|atuacoes?|desempenho|treinos?|treinamento|brasileirao|campeonatos?|gols?|vitoria|derrota|empate|classificacao|cenarios?|confrontos?|onde assistir|horario|classico|relacionados|time principal)\b/,
  professionalGeneral: /\b(?:elenco|jogadores?|treinador|tecnico|comissao tecnica|temporada|preparacao)\b/,
  socialOnly: /\b(?:doa|doacao|acao social|acoes sociais|uniformes? para times|campanha solidaria)\b/,
};
function firstDescriptionSentence(value) {
  const plain = String(value ?? "").replace(/<[^>]*>/g, " ").trim();
  return normalizeNewsText(plain.split(/[.!?](?:\s|$)/, 1)[0].slice(0, 240));
}

function hasSpecificMarketSubject(text) {
  if (!text || NEWS_CATEGORY_PATTERNS.finance.test(text) || NEWS_CATEGORY_PATTERNS.personalLegal.test(text)) return false;
  if (/\bsub ?\d{2}\b|\b(?:futebol feminino|equipe feminina|time feminino|vasco feminino)\b/.test(text)) return false;

  const broadWindow = /\bcontratacoes? do vasco\b/;
  const vascoAction = /\bvasco\b.{0,70}\b(?:contratacao|contrata|contratou|contratado|reforco|sonda|interesse em|negocia|proposta por|renova|renovacao|empresta|emprestimo de|vende|libera|acerta|acerto com|anuncia|anunciou|oficializa|confirma|monitora|busca|observa)\b.{0,90}\b(?:atacante|zagueiro|lateral|goleiro|meia|volante|jogador|atleta|reforco|contratacao|renovacao|contrato|proposta|emprestimo|nome|nomes|[a-z]{3,}(?: [a-z]{3,})?)\b/;
  const playerExit = /\b(?:atacante|zagueiro|lateral|goleiro|meia|volante|jogador|atleta)\b.{0,70}\b(?:deixa|sai|renova|negocia|contratado|emprestado|nao joga mais|nao deve permanecer|nao permanece|nao segue)\b/;
  const departure = /\b(?:de saida do|deixa o|sai do)\b.{0,65}\bvasco\b|\b(?:vasco\b.{0,45}\b(?:anuncia|anunciou|oficializa|comunica|confirma)\b.{0,35}\b(?:saida|desligamento|libera|emprestimo|venda)\b)|\b(?:nao joga mais|nao deve permanecer|nao permanece|nao permanecera|nao segue)\b.{0,70}\b(?:vasco|clube)\b|\b(?:deve|pode|tende a) deixar (?:o )?clube\b|\bvasco\b.{0,55}\bfora dos planos\b/;
  const renewal = /\b(?:renova|renovacao|renovou|renovar contrato|estende contrato)\b.{0,70}\b(?:vasco|com [a-z]{3,}|de contrato)\b/;
  const negotiatedStay = /\bnegociacoes com o vasco\b.{0,100}\b(?:permanecer|renovacao|contrato|jogador)\b/;
  const incoming = /\b(?:proposta por [a-z]{3,}|acerto com o vasco|chega ao vasco|aguardado no vasco|retorno ao vasco|volta ao vasco)\b/;
  const loanOut = /\b(?:empresta|emprestimo de|oficializa emprestimo)\b.{0,65}\b(?:ao|para) [a-z]{3,}\b/;
  const monitoring = /\bvasco\b.{0,45}\b(?:monitora|observa)\b.{0,90}\b(?:nomes?|jogadores?|atacante|zagueiro|lateral|goleiro|meia|volante|meio campo)\b/;
  const profileAfterDeparture = /\bvasco\b.{0,120}\b(?:perfil|busca|procura)\b.{0,100}\b(?:apos )?saida de\b/;

  return NEWS_CATEGORY_PATTERNS.market.test(text)
    && (broadWindow.test(text) || vascoAction.test(text) || playerExit.test(text)
      || departure.test(text) || renewal.test(text) || negotiatedStay.test(text)
      || incoming.test(text) || loanOut.test(text) || monitoring.test(text) || profileAfterDeparture.test(text));
}

function categoryEvidence(text) {
  if (!text || NEWS_CATEGORY_PATTERNS.personalLegal.test(text)) return null;
  if (NEWS_CATEGORY_PATTERNS.female.test(text)) return { category: "Futebol feminino", strong: true };
  if (NEWS_CATEGORY_PATTERNS.base.test(text)) return { category: "Categorias de base", strong: true };
  if (NEWS_CATEGORY_PATTERNS.supporters.test(text)) return { category: "Torcida", strong: true };
  if (NEWS_CATEGORY_PATTERNS.finance.test(text) && /\b(?:vasco|clube|saf|diretoria|administrador judicial|folha salarial|orcamento|cofres)\b/.test(text)) {
    return { category: "Gestão", strong: true };
  }
  const sportsAbsenceWithExit = /\b(?:fica|ficara|estara) fora de (?:jogo|partida)\b/.test(text)
    && /\b(?:deve|pode|tende a) deixar (?:o )?clube\b/.test(text);
  if (sportsAbsenceWithExit) return { category: "Profissional", strong: true };
  if (hasSpecificMarketSubject(text)) return { category: "Mercado da bola", strong: true };
  if (NEWS_CATEGORY_PATTERNS.professionalStrong.test(text)) return { category: "Profissional", strong: true };
  if (NEWS_CATEGORY_PATTERNS.management.test(text)) return { category: "Gestão", strong: true };
  if (NEWS_CATEGORY_PATTERNS.professionalGeneral.test(text)) return { category: "Profissional", strong: false };
  return null;
}

export function classifyNewsCategory(title, description = "") {
  const headline = normalizeNewsText(title);
  const integratedDevelopmentStory = /\bsub ?\d{2} ao profissional\b/.test(headline)
    && /\b(?:marta|feminino)\b/.test(headline)
    && /\b(?:investimento|frutos)\b/.test(headline);
  if (integratedDevelopmentStory) return null;
  const titleEvidence = categoryEvidence(headline);
  if (titleEvidence?.strong) return titleEvidence.category;
  if (NEWS_CATEGORY_PATTERNS.socialOnly.test(headline)) return null;
  const summaryEvidence = categoryEvidence(firstDescriptionSentence(description));
  if (summaryEvidence?.strong) return summaryEvidence.category;
  return titleEvidence?.category || summaryEvidence?.category || null;
}

export function classifyMarket(title, description = "") {
  const headline = normalizeNewsText(title);
  const titleEvidence = categoryEvidence(headline);
  const summary = firstDescriptionSentence(description);
  const text = hasSpecificMarketSubject(headline) ? headline
    : (!titleEvidence?.strong && !NEWS_CATEGORY_PATTERNS.socialOnly.test(headline) && hasSpecificMarketSubject(summary) ? summary : "");
  if (!text) return null;

  const omnibus = /\bcontratacoes? do vasco\b/.test(text)
    && /\bquem chega\b/.test(text) && /\bquem fica\b/.test(text)
    && /\bquem vai embora\b/.test(text);
  if (omnibus) return null;

  const negotiatedStay = /\bnegociacoes com o vasco\b.{0,100}\b(?:permanecer|desejo de ficar|continuar)\b/.test(text);
  const renewal = /\b(?:renova|renovacao|renovou|renovar contrato|estende contrato)\b/.test(text) || negotiatedStay;
  const loanOut = /\bvasco\b.{0,60}\b(?:oficializa|anuncia|confirma|empresta)\b.{0,50}\bemprestimo\b.{0,75}\b(?:ao|para) [a-z]{3,}\b/.test(text)
    || /\bemprestimo de [a-z]{3,}(?: [a-z]{3,})?\b.{0,45}\b(?:ao|para) [a-z]{3,}\b/.test(text);
  const rejectedArrival = /\bnao (?:subira|vai subir|fara|vai fazer)\b.{0,35}\bproposta\b|\bnao fara nova investida\b/.test(text);
  const arrival = !rejectedArrival && /\b(?:contratacao|contrata|contratou|contratado|reforco|sonda|interesse em|proposta por|acerta|acerto com|assina|chega ao vasco|aguardado no vasco|retorno ao vasco|volta ao vasco)\b/.test(text);
  const departure = loanOut || /\b(?:saida de|deixa o vasco|deixara o vasco|nao joga mais pelo vasco|nao deve permanecer no vasco|nao permanece no vasco|nao permanece.{0,70}(?:vasco|clube)|nao permanecera.{0,70}(?:vasco|clube)|nao segue no vasco|de saida do vasco|sai do vasco|deve deixar (?:o )?clube|pode deixar (?:o )?clube|vende|venda de jogador|libera|quem deve sair|fora dos planos)\b/.test(text);

  if (rejectedArrival && /\bfora dos planos\b/.test(text)) return null;
  if (loanOut && arrival) return { direction: "departure", stage: MARKET_CONFIRMED.test(text) ? "Anunciado pela fonte" : "Notícia da fonte" };
  if (renewal) return { direction: "renewal", stage: MARKET_RUMOR.test(text) ? "Rumor" : MARKET_CONFIRMED.test(text) ? "Anunciado pela fonte" : MARKET_NEGOTIATION.test(text) ? "Negociação" : "Notícia da fonte" };
  if (arrival === departure) {
    if (/\b(?:vasco negocia com|negociacoes com o vasco|vasco tem proposta por)\b/.test(text)) {
      return { direction: "negotiation", stage: MARKET_RUMOR.test(text) ? "Rumor" : MARKET_NEGOTIATION.test(text) ? "Negociação" : "Notícia da fonte" };
    }
    return null;
  }

  const stage = MARKET_RUMOR.test(text) ? "Rumor"
    : MARKET_CONFIRMED.test(text) ? "Anunciado pela fonte"
      : MARKET_NEGOTIATION.test(text) ? "Negociação" : "Notícia da fonte";
  return { direction: arrival ? "arrival" : "departure", stage };
}

export function extractMarketPlayer(title) {
  const token = "[A-ZÀ-ÖØ-Þ][\\p{L}'’-]*";
  const person = "(" + token + "(?:\\s+" + token + "){0,2})";
  const functionWords = new Set(["a", "as", "ao", "aos", "com", "da", "das", "de", "do", "dos", "e", "em", "na", "nas", "no", "nos", "o", "os", "para", "pela", "pelo", "por", "um", "uma", "vasco"]);
  const patterns = [
    new RegExp("\\bVasco,\\s*" + person + "(?=\\s+(?:revela|confirma|deseja|quer|fala|avalia))", "u"),
    new RegExp(",\\s*" + person + "(?=\\s+(?:[Ff]ica|[Dd]eve|[Nn]ão|[Nn]ao|[Ee]stá|[Ee]sta))", "u"),
    new RegExp("\\b(?:sa[ií]da|adeus|despedida) de\\s+" + person + "(?=\\s|$|[,;])", "u"),
    new RegExp("\\b(?:renova.{0,4} com|[Nn]egocia.{0,5} com)\\s+" + person + "(?=\\s|$)", "u"),
    new RegExp("^[Dd]e sa[ií]da do [^,]+,\\s*" + person + "(?=\\s+(?:e|é|eh|aguardado|sera|vai))", "u"),
    new RegExp("^" + person + "(?=\\s+(?:[Cc]onfirma|[Ff]ica|[Nn]ão|[Nn]ao|[Rr]evela|[Éé]|[Ee]h|[Ee]sta|[Dd]eve|[Vv]olta))", "u"),
  ];
  const raw = String(title || "");
  for (const pattern of patterns) {
    const match = raw.match(pattern);
    if (!match) continue;
    const candidate = match[1].trim();
    const nameWords = candidate.split(/\s+/).map(normalizeNewsText);
    if (functionWords.has(nameWords[0]) || functionWords.has(nameWords[nameWords.length - 1])) continue;
    return candidate;
  }
  return null;
}

function movementType(direction, text) {
  const normalized = normalizeNewsText(text);
  if (direction === "renewal") return /\b(?:renova|renovacao|renovou|renovar contrato)\b/.test(normalized) ? "Renovação" : "Permanência";
  if (direction === "negotiation") return "Tratativa";
  if (normalized.includes("emprest")) return "Empréstimo";
  return direction === "arrival" ? "Contratação" : "Saída";
}

function movementStage(text, section = "") {
  const normalized = normalizeNewsText(text);
  if (MARKET_CONFIRMED.test(normalized)) return "Anunciado pela fonte";
  if (/\b(?:pode|podera|deve|tende|tendencia|interesse|sonda|avalia|negociavel)\b/.test(normalized)
    || /\bpode\b/.test(normalizeNewsText(section))) return "Rumor";
  if (MARKET_NEGOTIATION.test(normalized)) return "Negociação";
  return "Notícia da fonte";
}

function extractStructuredMarketMovements(title, description) {
  if (!/\bcontratacoes? do vasco\b/.test(normalizeNewsText(title))) return [];
  const raw = String(description || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
  const headings = [...raw.matchAll(/\b(Quem pode chegar|Quem chega|Quem fica|Quem pode sair|Quem sai)\b/gi)];
  if (!headings.length) return [];
  const movements = [];
  const labelPattern = /(^|[.!?]\s+|\s)([A-ZÀ-ÖØ-Þ][\p{L}'’-]*(?:\s+[A-ZÀ-ÖØ-Þ][\p{L}'’-]*){0,2}):/gu;
  for (let index = 0; index < headings.length; index += 1) {
    const heading = normalizeNewsText(headings[index][1]);
    const sectionStart = headings[index].index + headings[index][0].length;
    const sectionEnd = headings[index + 1]?.index ?? raw.length;
    const section = raw.slice(sectionStart, sectionEnd);
    const expectedDirection = heading.includes("chega") ? "arrival"
      : heading.includes("fica") ? "renewal" : "departure";
    const labels = [...section.matchAll(labelPattern)];
    for (let labelIndex = 0; labelIndex < labels.length; labelIndex += 1) {
      const label = labels[labelIndex];
      const player = label[2].trim();
      const detailStart = label.index + label[0].length;
      const detailEnd = labels[labelIndex + 1]?.index ?? section.length;
      const detail = section.slice(detailStart, detailEnd).trim();
      const normalized = normalizeNewsText(detail);
      if (!detail || /\b(?:sub ?\d{2}|futebol feminino|equipe feminina|time feminino|vasco feminino)\b/.test(normalized)) continue;

      const explicitArrival = /\b(?:assinou|pre contrato|reforco|tem interesse|interesse no|contratara|contratou|chega|acerto|acertou|foi contratado)\b/.test(normalized);
      const explicitStay = /\b(?:renovou|renovacao|renovar|ficara|permanecera|opcao de compra|acionou.{0,30}compra|continuara)\b/.test(normalized);
      const explicitDeparture = /\b(?:foi emprestado|emprestado|saiu|deixara|nao sera renovado|nao renovara|liberado|retornar|nao esta nos planos|pode deixar|sera negociavel|e negociavel)\b/.test(normalized);
      const isExplicit = expectedDirection === "arrival" ? explicitArrival
        : expectedDirection === "renewal" ? explicitStay : explicitDeparture;
      if (!isExplicit) continue;
      movements.push({
        player,
        direction: expectedDirection,
        stage: movementStage(detail, heading),
        type: movementType(expectedDirection, detail),
      });
    }
  }
  const seen = new Set();
  return movements.filter(movement => {
    const key = normalizeNewsText(movement.player) + "|" + movement.direction;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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
    const market = classifyMarket(title, description);
    const marketMovements = market
      ? [{ ...market, player: extractMarketPlayer(title), type: movementType(market.direction, title) }]
      : [];
    marketMovements.push(...extractStructuredMarketMovements(title, description));
    candidates.push({
      id: url,
      title,
      url,
      source: String(item.source?.name || item.source || "ge"),
      publishedAt,
      category,
      description: rssDescription(item),
      imageUrl: parsedImage(item),
      market,
      marketMovements,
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
