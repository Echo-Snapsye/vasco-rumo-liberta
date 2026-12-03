const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const categories = ["Profissional", "Mercado", "Base", "Feminino", "Torcida", "Gestão"];

function formatDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Data não informada";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(date) + " · Brasília";
}

function sourceLink(item) {
  return `<a class="news-source-link" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Ler no ${esc(item.source || "ge")} ↗</a>`;
}

function imageMarkup(item, className) {
  if (!item.imageUrl) return `<div class="${className} news-image-empty" role="img" aria-label="Imagem não disponível"><span>Imagem não disponível</span></div>`;
  return `<img class="${className}" src="${esc(item.imageUrl)}" alt="${esc(item.title)}" loading="lazy" referrerpolicy="no-referrer" data-news-image>`;
}

function marketItem(item) {
  return `<article class="news-market-item"><span class="news-market-stage">${esc(item.market.stage)}</span><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a><small>${esc(item.source)} · ${esc(formatDate(item.publishedAt))}</small></article>`;
}

export function renderNewsPortal(payload, selectedCategory = "Todas") {
  const all = Array.isArray(payload?.data)
    ? payload.data.slice().sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    : [];
  const filtered = selectedCategory === "Todas" ? all : all.filter(item => item.category === selectedCategory);
  const [lead, ...following] = filtered;
  const secondary = following.slice(0, 4);
  const latest = following.slice(4, 24);
  const arrivals = all.filter(item => item.market?.direction === "arrival").slice(0, 6);
  const departures = all.filter(item => item.market?.direction === "departure").slice(0, 6);

  const categoryButtons = ["Todas", ...categories].map(category => {
    const count = category === "Todas" ? all.length : all.filter(item => item.category === category).length;
    return `<button class="news-category${category === selectedCategory ? " active" : ""}" type="button" data-news-category="${esc(category)}" aria-pressed="${category === selectedCategory}">${esc(category)} <span>${count}</span></button>`;
  }).join("");

  const leadMarkup = lead
    ? `<article class="news-lead">${imageMarkup(lead, "news-lead-image")}<div class="news-lead-copy"><span class="news-category-label">${esc(lead.category)}</span><h3>${esc(lead.title)}</h3><p class="news-meta">${esc(lead.source)} · ${esc(formatDate(lead.publishedAt))}</p>${sourceLink(lead)}</div></article>`
    : `<div class="news-empty">${payload?.error ? esc(payload.error) : "Ainda não há notícias do Vasco disponíveis no feed."}</div>`;

  const secondaryMarkup = secondary.length
    ? `<div class="news-secondary-grid">${secondary.map(item => `<article class="news-secondary">${imageMarkup(item, "news-secondary-image")}<div class="news-secondary-copy"><span class="news-category-label">${esc(item.category)}</span><h3><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a></h3><p class="news-meta">${esc(item.source)} · ${esc(formatDate(item.publishedAt))}</p></div></article>`).join("")}</div>`
    : "";

  const latestMarkup = latest.length
    ? latest.map(item => `<article class="news-latest-item"><time datetime="${esc(item.publishedAt)}">${esc(formatDate(item.publishedAt))}</time><div><span class="news-category-label">${esc(item.category)}</span><h3><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a></h3><p>${esc(item.source)} · ${sourceLink(item)}</p></div></article>`).join("")
    : `<p class="news-empty-inline">${filtered.length > 1 ? "Você chegou ao fim das notícias desta categoria." : "Nenhuma outra notícia disponível nesta categoria."}</p>`;

  const marketMarkup = `<section class="news-market-column"><div class="news-market-panel"><p class="eyebrow">MERCADO DA BOLA</p><h3>Chegadas</h3>${arrivals.length ? arrivals.map(marketItem).join("") : '<p class="news-empty-inline">Nenhuma notícia de chegada identificada no feed.</p>'}</div><div class="news-market-panel"><h3>Saídas</h3>${departures.length ? departures.map(marketItem).join("") : '<p class="news-empty-inline">Nenhuma notícia de saída identificada no feed.</p>'}</div></section>`;

  return `<div class="news-category-bar" aria-label="Categorias de notícias">${categoryButtons}</div><div class="news-layout"><div class="news-main-column">${leadMarkup}${secondaryMarkup}<section class="news-latest-panel"><div class="news-subhead"><p class="eyebrow">ACOMPANHE</p><h3>Últimas notícias</h3></div>${latestMarkup}</section></div>${marketMarkup}</div>`;
}

export { formatDate as formatNewsDate };
