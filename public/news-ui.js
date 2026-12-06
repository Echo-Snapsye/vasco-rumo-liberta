import { newsArticlePath } from "./news-route.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const categories = ["Profissional", "Mercado da bola", "Categorias de base", "Futebol feminino", "Torcida", "Gestão"];

function formatDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Data não informada";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(date) + " · Brasília";
}

function formatLatestTime(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return { time: "--:--", date: "Data indisponível" };
  const options = { timeZone: "America/Sao_Paulo" };
  return {
    time: new Intl.DateTimeFormat("pt-BR", { ...options, hour: "2-digit", minute: "2-digit" }).format(date),
    date: new Intl.DateTimeFormat("pt-BR", { ...options, day: "2-digit", month: "2-digit" }).format(date),
  };
}

function sourceLink(item) {
  return `<a class="news-source-link" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Ler no ${esc(item.source || "ge")} ↗</a>`;
}

function imageMarkup(item, className) {
  if (!item.imageUrl) return `<div class="${className} news-image-empty" role="img" aria-label="Imagem não disponível"><span>Imagem não disponível</span></div>`;
  return `<img class="${className}" src="${esc(item.imageUrl)}" alt="${esc(item.title)}" loading="lazy" referrerpolicy="no-referrer" data-news-image>`;
}

const marketStagePriority = { "Notícia da fonte": 1, "Rumor": 2, "Negociação": 3, "Anunciado pela fonte": 4 };

function sourcesNotAlreadyIncluded(sources, item) {
  const key = item.id || item.url || item.title;
  return !sources.some(source => (source.id || source.url || source.title) === key);
}

function marketPlayerWords(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
}

function validMarketPlayer(value) {
  const words = marketPlayerWords(value);
  const functionWords = new Set(["a", "as", "ao", "aos", "com", "da", "das", "de", "do", "dos", "e", "em", "na", "nas", "no", "nos", "o", "os", "para", "pela", "pelo", "por", "um", "uma", "vasco"]);
  return words.length > 0 && !functionWords.has(words[0]) && !functionWords.has(words[words.length - 1]);
}

function sameMarketPlayer(left, right) {
  const a = marketPlayerWords(left);
  const b = marketPlayerWords(right);
  if (!a.length || !b.length) return false;
  if (a.join(" ") === b.join(" ")) return true;
  const longer = a.length > b.length ? a : b;
  const shorter = a.length > b.length ? b : a;
  return shorter.length >= 2 && longer.length === shorter.length + 1
    && shorter.every((word, index) => word === longer[index + 1]);
}

function collectMarketMovements(items) {
  const grouped = new Map();
  for (const item of items) {
    if (!["Mercado da bola", "Profissional"].includes(item.category)) continue;
    const movements = Array.isArray(item.marketMovements) && item.marketMovements.length
      ? item.marketMovements
      : item.market ? [{ ...item.market, player: item.market.player || null, type: item.market.type || "" }] : [];
    for (const movement of movements) {
      if (!["arrival", "departure", "renewal", "negotiation"].includes(movement.direction)) continue;
      const hasPlayer = Boolean(String(movement.player || "").trim());
      if (hasPlayer && !validMarketPlayer(movement.player)) continue;
      const existing = hasPlayer
        ? [...grouped.values()].find(entry => entry.movement.player && sameMarketPlayer(entry.movement.player, movement.player))
        : null;
      if (!existing) {
        const identity = hasPlayer ? "player:" + marketPlayerWords(movement.player).join(" ") : "story:" + (item.id || item.url || item.title);
        grouped.set(identity, { item, movement: { ...movement }, sources: [item] });
        continue;
      }
      if (sourcesNotAlreadyIncluded(existing.sources, item)) existing.sources.push(item);
      const canonicalName = marketPlayerWords(existing.movement.player).length <= marketPlayerWords(movement.player).length
        ? existing.movement.player : movement.player;
      if ((marketStagePriority[movement.stage] || 0) > (marketStagePriority[existing.movement.stage] || 0)) {
        existing.movement = { ...movement, player: canonicalName };
      } else {
        existing.movement.player = canonicalName;
      }
      if (!existing.movement.type && movement.type) existing.movement.type = movement.type;
    }
  }
  return [...grouped.values()];
}

function marketItem(entry) {
  const { item, movement, sources } = entry;
  const stage = movement.stage || "Notícia da fonte";
  const stageClass = stage === "Rumor" ? "rumor" : stage === "Negociação" ? "negotiation" : stage === "Anunciado pela fonte" ? "reported" : "source";
  const related = sources.slice(1).map(source => `<small class="news-market-related"><a href="${esc(newsArticlePath(source))}">${esc(source.source || "ge")} · ${esc(source.title)}</a></small>`).join("");
  return `<article class="news-market-item"><span class="news-market-stage stage-${stageClass}">${esc(stage)}</span>${movement.player ? `<strong class="news-market-player">${esc(movement.player)}</strong>` : ""}${movement.type ? `<small class="news-market-type">${esc(movement.type)}</small>` : ""}<a href="${esc(newsArticlePath(item))}">${esc(item.title)}</a><small>${esc(item.source)} · ${esc(formatDate(item.publishedAt))}</small>${related}</article>`;
}

function marketStageMarkup(item) {
  if (!item?.market?.stage) return "";
  const stage = item.market.stage;
  const stageClass = stage === "Rumor" ? "rumor" : stage === "Negociação" ? "negotiation" : stage === "Anunciado pela fonte" ? "reported" : "source";
  return `<span class="news-market-stage stage-${stageClass} news-latest-market-stage">${esc(stage)}</span>`;
}

export function renderNewsArticle(item, error = "") {
  if (!item) return `<section class="news-article-unavailable"><p class="eyebrow">${error ? "PORTAL INDISPONÍVEL" : "NOTÍCIA INDISPONÍVEL"}</p><h2>${error ? "Não foi possível carregar esta notícia." : "Esta notícia não está mais no feed."}</h2><p>${error ? esc(error) : "O link pode ter expirado ou a fonte pode ter removido a publicação. Volte ao portal para ver as notícias disponíveis."}</p>${error ? '<button class="news-retry-button" type="button" data-news-article-retry>Tentar novamente</button>' : ""}<a class="news-back-link" href="/#news-view">← Voltar ao portal de notícias</a></section>`;
  const published = formatLatestTime(item.publishedAt);
  const dateLabel = `${published.date} às ${published.time} · Brasília`;
  const articleSourceUrl = /^https:\/\/(?:ge\.globo\.com|globoesporte\.globo\.com)\//i.test(String(item.url || "")) ? item.url : null;
  const originalLink = articleSourceUrl
    ? `<a class="news-original-button" href="${esc(articleSourceUrl)}" target="_blank" rel="noopener noreferrer">Ler matéria completa no ${esc(item.source || "ge")} ↗</a>`
    : '<p class="news-description-missing">O link original não está disponível.</p>';
  return `<a class="news-back-link" href="/#news-view">← Voltar às notícias</a><article class="news-reading-article"><header class="news-reading-header"><span class="news-category-label">${esc(item.category || "Sem categoria")}</span><h1>${esc(item.title)}</h1><p class="news-reading-meta"><span>${esc(item.source || "ge")}</span><time datetime="${esc(item.publishedAt)}">${esc(dateLabel)}</time></p></header><figure class="news-reading-figure">${imageMarkup(item, "news-reading-image")}<figcaption>${esc(item.imageUrl ? `Imagem da matéria · ${item.source || "ge"}` : "Imagem não disponibilizada pela fonte")}</figcaption></figure><div class="news-reading-body">${item.description ? `<p>${esc(item.description)}</p>` : '<p class="news-description-missing">A fonte não disponibilizou um resumo para esta notícia no RSS.</p>'}</div><aside class="news-original-source"><p class="eyebrow">FONTE ORIGINAL</p><p>O resumo acima foi fornecido pelo RSS. Leia a matéria completa no site da fonte.</p>${originalLink}</aside></article>`;
}

export function renderNewsPortal(payload, selectedCategory = "Todas") {
  const all = Array.isArray(payload?.data)
    ? payload.data.slice().sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    : [];
  const filtered = selectedCategory === "Todas" ? all : all.filter(item => item.category === selectedCategory);
  const [lead, ...following] = filtered;
  const secondary = following.slice(0, 4);
  const latest = following.slice(4, 24);
  const selectedMovements = collectMarketMovements(all);
  const marketMovements = selectedCategory === "Todas"
    ? selectedMovements
    : selectedMovements.filter(entry => entry.sources.some(source => source.category === selectedCategory));
  const arrivals = marketMovements.filter(entry => entry.movement.direction === "arrival").slice(0, 6);
  const departures = marketMovements.filter(entry => entry.movement.direction === "departure").slice(0, 6);
  const negotiations = marketMovements.filter(entry => ["renewal", "negotiation"].includes(entry.movement.direction)).slice(0, 6);

  const categoryButtons = ["Todas", ...categories].map(category => {
    const count = category === "Todas" ? all.length : all.filter(item => item.category === category).length;
    return `<button class="news-category${category === selectedCategory ? " active" : ""}" type="button" data-news-category="${esc(category)}" aria-pressed="${category === selectedCategory}">${esc(category)} <span>${count}</span></button>`;
  }).join("");

  const leadMarkup = lead
    ? `<article class="news-lead">${imageMarkup(lead, "news-lead-image")}<div class="news-lead-copy"><div class="news-lead-kicker"><span class="news-category-label">${esc(lead.category || "Sem categoria")}</span><span class="news-meta">${esc(lead.source)} · ${esc(formatDate(lead.publishedAt))}</span></div><h3><a href="${esc(newsArticlePath(lead))}">${esc(lead.title)}</a></h3>${sourceLink(lead)}</div></article>`
    : `<div class="news-empty">${payload?.error ? esc(payload.error) : "Ainda não há notícias do Vasco disponíveis no feed."}</div>`;

  const secondaryMarkup = secondary.length
    ? `<div class="news-secondary-grid">${secondary.map(item => `<article class="news-secondary">${imageMarkup(item, "news-secondary-image")}<div class="news-secondary-copy"><span class="news-category-label">${esc(item.category || "Sem categoria")}</span><h3><a href="${esc(newsArticlePath(item))}">${esc(item.title)}</a></h3><p class="news-meta">${esc(item.source)} · ${esc(formatDate(item.publishedAt))}</p></div></article>`).join("")}</div>`
    : "";

  const latestMarkup = latest.length
    ? latest.map(item => {
      const published = formatLatestTime(item.publishedAt);
      return `<article class="news-latest-item">${imageMarkup(item, "news-latest-image")}<time datetime="${esc(item.publishedAt)}"><strong>${esc(published.time)}</strong><small>${esc(published.date)}</small></time><div class="news-latest-copy"><span class="news-category-label">${esc(item.category || "Sem categoria")}</span>${marketStageMarkup(item)}<h3><a href="${esc(newsArticlePath(item))}">${esc(item.title)}</a></h3><span class="news-latest-source">${esc(item.source)} · ${sourceLink(item)}</span></div></article>`;
    }).join("")
    : `<p class="news-empty-inline">${filtered.length > 1 ? "Você chegou ao fim das notícias desta categoria." : "Nenhuma outra notícia disponível nesta categoria."}</p>`;

  const marketMarkup = `<section class="news-market-column"><div class="news-market-panel arrivals-panel"><p class="eyebrow">MERCADO DA BOLA</p><h3><span aria-hidden="true">↗</span> Chegadas</h3>${arrivals.length ? arrivals.map(marketItem).join("") : '<p class="news-empty-inline">Nenhuma notícia de chegada identificada no feed.</p>'}</div><div class="news-market-panel departures-panel"><p class="eyebrow">JANELA DO VASCO</p><h3><span aria-hidden="true">↘</span> Saídas</h3>${departures.length ? departures.map(marketItem).join("") : '<p class="news-empty-inline">Nenhuma notícia de saída identificada no feed.</p>'}</div><div class="news-market-panel negotiations-panel"><p class="eyebrow">MERCADO DA BOLA</p><h3><span aria-hidden="true">↔</span> Negociações</h3>${negotiations.length ? negotiations.map(marketItem).join("") : '<p class="news-empty-inline">Nenhuma negociação identificada no feed.</p>'}</div></section>`;

  return `<div class="news-category-bar" aria-label="Categorias de notícias">${categoryButtons}</div><div class="news-layout"><div class="news-main-column">${leadMarkup}${secondaryMarkup}<section class="news-latest-panel"><div class="news-subhead"><p class="eyebrow">ACOMPANHE</p><h3>Últimas notícias</h3></div>${latestMarkup}</section></div>${marketMarkup}</div>`;
}

export function renderHomeNewsHighlights(payload) {
  const items = Array.isArray(payload?.data)
    ? payload.data.slice().sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, 3)
    : [];
  if (!items.length) return `<p class="home-empty">${esc(payload?.error || "Nenhuma notícia do Vasco está disponível no feed neste momento.")}</p>`;
  return `<div class="home-news-list">${items.map((item, index) => {
    const summary = String(item.description || "").trim();
    const excerpt = summary ? `${esc(summary.slice(0, 150))}${summary.length > 150 ? "…" : ""}` : "Resumo não disponibilizado pela fonte.";
    const marketStage = item.market?.stage ? `<span class="home-news-market-stage">${esc(item.market.stage)}</span>` : "";
    return `<article class="home-news-item${index === 0 ? " featured" : ""}"><a class="home-news-image-link" href="${esc(newsArticlePath(item))}" aria-label="Abrir notícia: ${esc(item.title)}">${imageMarkup(item, "home-news-image")}</a><div class="home-news-copy"><span class="news-category-label">${esc(item.category || "Sem categoria")}</span>${marketStage}<h3><a href="${esc(newsArticlePath(item))}">${esc(item.title)}</a></h3>${index === 0 ? `<p>${excerpt}</p>` : ""}<small>${esc(item.source || "ge")} · ${esc(formatDate(item.publishedAt))}</small></div></article>`;
  }).join("")}</div>`;
}

export { formatDate as formatNewsDate };
