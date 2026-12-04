import { buildScenarioPage } from "/scenario-engine.js?v=projected-position-1";
import { buildZoneLegend, getFormResults, getZoneInfo } from "/standings-ui.js?v=zone-form-fix-1";
import { formatMatchClock, matchClockId, normalizeMatchStatus, syncMatchClock } from "/match-clock.js?v=match-clock-1";
import { renderLineupDetails } from "/lineup-ui.js?v=lineups-1";
import { renderNewsPortal, renderNewsArticle, formatNewsDate, renderHomeNewsHighlights } from "/news-ui.js?v=news-article-2";
import { findNewsArticle, newsSlugFromPath } from "/news-route.js?v=article-1";
import { PLAYER_RANKINGS, renderRanking, renderSquad, renderPlayerProfile, collectComparablePlayers, renderComparator, renderComparison, filterPlayerRows, positionLabel } from "/statistics-ui.js?v=player-history-2";
import { renderVascoHistory } from "/vasco-history.js?v=history-titles-3";
import { groupResults, formatResultDate, formatResultTime, resultOutcome } from "/results-ui.js?v=results-groups-2";
import { summarizeVascoStandings, findVascoNextMatch, renderHomeNextMatch, renderHomeRecentResults } from "/home-ui.js?v=portal-home-1";

const $ = id => document.getElementById(id);
const newsStorySlug = newsSlugFromPath(location.pathname);
const playerProfileId = /^\/jogadores\/(\d{1,15})\/?$/i.exec(location.pathname)?.[1] || null;
if (newsStorySlug) {
  document.body.classList.add("news-reading-mode");
  $("news-article-view").hidden = false;
}
if (playerProfileId) {
  document.body.classList.add("player-reading-mode");
  $("player-profile-view").hidden = false;
}
const state = { season: "2026", teams: [], standings: null, next: null, recent: null, scenarios: null, scenarioPage: 1, apiConnected: false };
let resultsMode = "date";
const openResultGroups = new Map();
const matchClocks = new Map();
const lineupDetails = new Map();
const lineupLoads = new Map();
const lineupErrors = new Map();
const lineupRetryAt = new Map();
const openLineups = new Set();
let autoRefreshTimer = null;
let newsRefreshTimer = null;
let newsPayload = null;
let newsLoadedAt = 0;
let newsLoading = false;
let newsRetryAt = 0;
let selectedNewsCategory = "Todas";
const statisticsCache = new Map();
const statisticsInflight = new Map();
let activeStatisticsKey = null;
let activeStatisticsRows = [];
let activeStatisticsSource = null;
const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

async function request(url, options = {}) {
  let response;
  try { response = await fetch(url, { ...options, signal: AbortSignal.timeout(15_000), cache: "no-store" }); }
  catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") throw new Error("A consulta demorou demais. Tente novamente mais tarde.");
    throw new Error("Não foi possível conectar ao servidor do site.");
  }
  let body = {};
  try { body = await response.json(); } catch { /* Resposta sem JSON recebe mensagem segura abaixo. */ }
  if (!response.ok) throw new Error(body.error || `A consulta falhou (HTTP ${response.status}).`);
  return body;
}

function setNotice(message, kind = "") {
  const notice = $("notice");
  notice.className = `notice${kind ? ` ${kind}` : ""}`;
  notice.textContent = message;
}

function setConnection(connected, text) {
  const node = $("connection");
  node.className = `connection${connected ? " ok" : text.includes("indisponível") ? " error" : ""}`;
  node.innerHTML = `<i></i><span>${esc(text)}</span>`;
}

function dataRows(payload) { return Array.isArray(payload?.data) ? payload.data : []; }
function teamLogoById(id) { return state.teams.find(team => String(team.id) === String(id))?.crestUrl || ""; }
function nameOf(team) { return team?.name || team?.shortName || "Clube"; }
function dateTime(value) {
  const timestamp = Date.parse(value || "");
  return Number.isFinite(timestamp) ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(timestamp) : "Data a confirmar";
}
function matchScore(match) {
  const home = match?.score?.home;
  const away = match?.score?.away;
  return home == null || away == null ? "– : –" : `${home} : ${away}`;
}
function statusLabel(match) {
  const status = normalizeMatchStatus(match?.status);
  if (status === "live") return "● AO VIVO";
  if (status === "halftime") return "INTERVALO";
  if (status === "finished") return "ENCERRADO";
  if (status === "postponed") return "ADIADO";
  if (status === "cancelled") return "CANCELADO";
  return dateTime(match?.kickoff);
}
function renderTeam(team, away = false) {
  const logo = teamLogoById(team?.id);
  const image = logo ? `<img class="team-logo" src="${esc(logo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : "";
  return `<span class="team-label${away ? " away" : ""}">${away ? "" : image}<span>${esc(nameOf(team))}</span>${away ? image : ""}</span>`;
}

function matchCardMarkup(match) {
  const now = performance.now();
  const date = dateTime(match.kickoff);
  const status = statusLabel(match);
  const statusKey = normalizeMatchStatus(match.status);
  const clockId = matchClockId(match);
  const clock = syncMatchClock(match, matchClocks.get(clockId), now);
  matchClocks.set(clockId, clock);
  const round = match.round == null ? "Brasileirão Série A" : `RODADA ${match.round}`;
  const statusMarkup = statusKey === "live"
    ? '<span class="live">● AO VIVO</span>'
    : statusKey === "halftime"
      ? '<span class="match-break">INTERVALO</span>'
      : `<span>${esc(status)}</span>`;
  const clockMarkup = statusKey === "live" || statusKey === "halftime"
    ? `<span class="match-clock${clock.baseSeconds == null ? " unavailable" : ""}" data-match-clock-id="${esc(clockId)}" title="${clock.baseSeconds == null ? "A API não informou o minuto da partida" : "Tempo sincronizado pelo minuto oficial da API"}">${esc(formatMatchClock(clock, now))}</span>`
    : "";
  const matchId = String(match.id ?? "");
  const isOpen = openLineups.has(matchId);
  const lineupMarkup = isOpen
    ? `<section class="lineup-drawer" id="lineup-${esc(matchId)}" aria-live="polite">${lineupLoads.has(matchId) ? '<div class="lineup-message">Carregando escalações…</div>' : lineupErrors.has(matchId) ? `<div class="lineup-message error">${esc(lineupErrors.get(matchId))}<button class="lineup-retry" type="button" data-lineup-retry="${esc(matchId)}">Tentar novamente</button></div>` : renderLineupDetails(lineupDetails.get(matchId), match)}</section>`
    : "";
  return `<article class="match">
    <div class="match-top"><span>${esc(round)} · ${esc(date)}</span><span class="match-status">${statusMarkup}${clockMarkup}</span></div>
    <div class="teams">${renderTeam(match.homeTeam)}<span class="score">${esc(matchScore(match))}</span>${renderTeam(match.awayTeam, true)}</div>
    <div class="match-state">${esc(match.venue || "Brasileirão Série A")}</div>
    <button class="lineup-toggle" type="button" data-lineup-toggle="${esc(matchId)}" aria-expanded="${isOpen}" aria-controls="lineup-${esc(matchId)}">${isOpen ? "Ocultar escalação" : "Ver escalação"}</button>
    ${lineupMarkup}
  </article>`;
}

function bindLineupControls(target) {
  target.querySelectorAll("[data-lineup-toggle]").forEach(button => button.addEventListener("click", () => {
    const id = button.dataset.lineupToggle;
    if (openLineups.has(id)) {
      openLineups.delete(id);
      renderAll();
      return;
    }
    openLineups.add(id);
    renderAll();
    if (!lineupDetails.has(id) && !lineupLoads.has(id) && !lineupErrors.has(id)) loadLineup(id);
  }));
  target.querySelectorAll("[data-lineup-retry]").forEach(button => button.addEventListener("click", () => loadLineup(button.dataset.lineupRetry, true)));
  tickMatchClocks();
}

function renderMatchCards(matches, target, emptyText) {
  if (!matches.length) {
    target.innerHTML = `<div class="loading">${esc(emptyText)}</div>`;
    return;
  }
  target.innerHTML = matches.map(matchCardMarkup).join("");
  bindLineupControls(target);
}

function renderResults() {
  const target = $("results");
  for (const details of target.querySelectorAll(".result-group")) openResultGroups.set(details.dataset.groupKey, details.open);
  const matches = dataRows(state.recent).filter(match => String(match.season) === String(state.season));
  const groups = groupResults(matches, { mode: resultsMode, season: state.season });
  document.querySelectorAll("[data-results-mode]").forEach(button => {
    button.classList.toggle("active", button.dataset.resultsMode === resultsMode);
    button.setAttribute("aria-pressed", String(button.dataset.resultsMode === resultsMode));
  });
  if (!groups.length) {
    target.innerHTML = `<div class="loading">${esc(state.recent?.warning || "A API não retornou partidas finalizadas da temporada atual.")}</div>`;
    return;
  }
  target.innerHTML = groups.map((group,index) => {
    const label = resultsMode === "round"
      ? (group.round == null ? "Rodada não informada" : `Rodada ${group.round}`)
      : formatResultDate(group.date);
    const sublabel = resultsMode === "round"
      ? `${group.matches.length} partidas · temporada ${esc(state.season)}`
      : `${group.matches.length} partidas${group.round == null ? "" : ` · rodada ${group.round}`}`;
    const opened = openResultGroups.has(group.key) ? openResultGroups.get(group.key) : index === 0;
    const single = group.matches.length === 1;
    return `<details class="result-group" data-group-key="${esc(group.key)}" ${opened ? "open" : ""}><summary><span>${esc(label)}</span><small>${sublabel}</small></summary><div class="result-group-matches${single ? " single-match" : ""}">${group.matches.map(match => { const outcome = resultOutcome(match); return `<div class="result-match result-${esc(outcome.key)}"><div class="result-match-meta"><span>${match.round == null ? "Rodada não informada" : `Rodada ${esc(match.round)}`}</span><time datetime="${esc(match.kickoff || "")}">${esc(formatResultTime(match.kickoff))} BRT</time></div><span class="result-outcome-badge">${esc(outcome.label)}</span>${matchCardMarkup(match)}</div>`; }).join("")}</div></details>`;
  }).join("");
  bindLineupControls(target);
  $("results-date").textContent = `${groups.reduce((sum,group) => sum + group.matches.length,0)} partidas encerradas · temporada ${state.season} · cache da API de 12 horas`;
}

async function loadLineup(id, force = false) {
  if (!id || lineupLoads.has(id)) return lineupLoads.get(id);
  if (!force && lineupRetryAt.has(id) && lineupRetryAt.get(id) > Date.now()) return;
  lineupErrors.delete(id);
  const pending = (async () => {
    try {
      const details = await request(`/api/matches/${encodeURIComponent(id)}/lineup`);
      lineupDetails.set(id, details);
      lineupRetryAt.delete(id);
    } catch (error) {
      lineupErrors.set(id, error.message || "Não foi possível carregar a escalação.");
      lineupRetryAt.set(id, Date.now() + 60_000);
    } finally {
      lineupLoads.delete(id);
      renderAll();
    }
  })();
  lineupLoads.set(id, pending);
  renderAll();
  return pending;
}

function tickMatchClocks() {
  const now = performance.now();
  document.querySelectorAll("[data-match-clock-id]").forEach(node => {
    const clock = matchClocks.get(node.dataset.matchClockId);
    if (clock) node.textContent = formatMatchClock(clock, now);
  });
}

function nearMatchWindow() {
  const now = Date.now();
  return dataRows(state.next).some(match => {
    const status = normalizeMatchStatus(match.status);
    if (status === "live" || status === "halftime") return true;
    const kickoff = Date.parse(match.kickoff || "");
    return Number.isFinite(kickoff) && kickoff >= now - 3 * 60 * 60_000 && kickoff <= now + 3 * 60 * 60_000;
  });
}

function imminentMatchWindow() {
  const now = Date.now();
  return dataRows(state.next).some(match => {
    const kickoff = Date.parse(match.kickoff || "");
    return Number.isFinite(kickoff) && kickoff >= now - 10 * 60_000 && kickoff <= now + 10 * 60_000;
  });
}

function scheduleAutoRefresh() {
  clearTimeout(autoRefreshTimer);
  const delay = imminentMatchWindow() ? 60_000 : nearMatchWindow() ? 5 * 60_000 : 15 * 60_000;
  autoRefreshTimer = setTimeout(() => {
    if (document.visibilityState === "visible") {
      loadInitial().catch(error => setNotice(error.message, "error")).finally(scheduleAutoRefresh);
    } else {
      scheduleAutoRefresh();
    }
  }, delay);
}

function renderStandings() {
  const rows = dataRows(state.standings).slice().sort((a, b) => Number(a.position) - Number(b.position));
  if (!rows.length) return;
  const table = $("table");
  table.innerHTML = rows.map(row => {
    const team = row.team || {};
    const vasco = /vasco/i.test(nameOf(team));
    const zone = getZoneInfo(row.zone);
    const crest = teamLogoById(team.id);
    const logo = crest ? `<img class="team-logo" src="${esc(crest)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : "";
    const form = getFormResults(row.form);
    const formDots = form.length
      ? `<span class="form-dots" role="list" aria-label="Forma recente fornecida pela API">${form.map(result => `<span class="form-dot ${result.className}" role="listitem" title="${result.label}" aria-label="${result.label}"></span>`).join("")}</span>`
      : `<span class="form-empty" title="A API não informou resultados recentes">—</span>`;
    return `<tr class="${vasco ? "vasco" : ""}">
      <td class="rank-cell"><span class="rank-display"><span class="zone-band ${zone.className}" title="${esc(zone.label)}" aria-label="${esc(zone.label)}"></span><span>${esc(row.position)}</span></span></td><td class="club"><span class="team-label">${logo}<span>${esc(nameOf(team))}</span></span></td>
      <td class="num">${esc(row.points)}</td><td class="num">${esc(row.played)}</td><td class="num">${esc(row.won)}</td><td class="num">${esc(row.drawn)}</td><td class="num">${esc(row.lost)}</td>
      <td class="num">${esc(row.goalsFor)}</td><td class="num">${esc(row.goalsAgainst)}</td><td class="num">${esc(row.goalDiff)}</td><td class="form-cell">${formDots}</td>
    </tr>`;
  }).join("");
  $("zone-legend").innerHTML = buildZoneLegend(rows).map(zone => `<span class="zone-legend-item"><i class="zone-band ${zone.className}" aria-hidden="true"></i><span>${esc(zone.label)}${zone.ranks ? ` · ${esc(zone.ranks)}` : ""}</span></span>`).join("");
  const summary = summarizeVascoStandings({ data: rows });
  if (summary) {
    $("position").textContent = `${summary.position}º`;
    $("points").textContent = String(summary.points ?? "—");
    $("record").textContent = `${summary.won ?? "—"} V • ${summary.drawn ?? "—"} E • ${summary.lost ?? "—"} D`;
    $("zone").textContent = summary.zone;
    $("distance").textContent = summary.insideZone ? "Na zona" : summary.gap == null ? "—" : summary.gap === 0 ? "Empatado" : `${summary.gap} pts`;
    $("distance-label").textContent = summary.cutPosition == null
      ? "A API não informou as zonas continentais"
      : summary.insideZone ? `Dentro das posições continentais · corte ${summary.cutPosition}º`
        : summary.gap === 0 ? `Pontos iguais ao corte · ${summary.cutPosition}º`
          : `Para alcançar o corte continental · ${summary.cutPosition}º`;
  }
  const updated = state.standings.updatedAt ? new Date(state.standings.updatedAt) : null;
  $("table-date").textContent = updated ? `Tabela recebida em ${dateTime(updated.toISOString())}${state.standings.stale ? " · usando cópia em cache" : ""}.` : "";
}

function renderHomeDashboard() {
  const crest = state.teams.find(team => /vasco/i.test(`${team.name || ""} ${team.shortName || ""} ${team.slug || ""}`))?.crestUrl;
  const crestNode = document.querySelector(".header .crest");
  if (crestNode && /^https:\/\//i.test(String(crest || "")) && crestNode.dataset.crestUrl !== crest) {
    crestNode.dataset.crestUrl = crest;
    crestNode.innerHTML = `<img src="${esc(crest)}" alt="Escudo do Vasco da Gama" referrerpolicy="no-referrer">`;
    crestNode.querySelector("img").addEventListener("error", () => {
      crestNode.textContent = "V";
      delete crestNode.dataset.crestUrl;
    }, { once: true });
  }
  const match = findVascoNextMatch(state.next);
  const matchStatus = normalizeMatchStatus(match?.status);
  $("home-next-match").innerHTML = renderHomeNextMatch(match, teamLogoById);
  $("home-match-state").textContent = match
    ? ["live", "halftime"].includes(matchStatus) ? matchStatus === "halftime" ? "INTERVALO" : "AO VIVO" : match.round == null ? "PRÓXIMO JOGO" : `RODADA ${match.round}`
    : "SEM JOGO INFORMADO";
  $("home-match-state").classList.toggle("live-label-live", match && ["live", "halftime"].includes(matchStatus));
  $("home-last-results").innerHTML = renderHomeRecentResults(state.recent, state.season, teamLogoById);
  if (newsPayload) renderHomeNews();
}

function renderHomeNews() {
  const target = $("home-news-highlights");
  if (!target || !newsPayload) return;
  target.innerHTML = renderHomeNewsHighlights(newsPayload);
  bindNewsImages(target);
}

function renderScenarios() {
  if (!state.scenarios) return;
  const matrix = buildScenarioPage(state.scenarios.standings, state.scenarios.matches, state.scenarioPage, 25);
  const roundLabel = matrix.round == null ? "Próxima rodada" : `Rodada ${matrix.round}`;
  $("scenario-round").textContent = roundLabel;
  if (matrix.error) {
    $("scenario-summary").textContent = matrix.error;
    $("scenarios").innerHTML = `<div class="loading">${esc(matrix.error)}</div>`;
    $("scenario-pagination").hidden = true;
    $("scenario-legend").hidden = true;
    return;
  }

  const columns = matrix.matches.map(match => {
    const home = nameOf(match.homeTeam);
    const away = nameOf(match.awayTeam);
    const live = match.status === "live" || match.status === "halftime";
    return `<th><span class="matrix-fixture">${esc(home)}<small> x ${esc(away)}</small>${live ? "<small class=\"live\">AO VIVO · possibilidades restantes</small>" : ""}</span></th>`;
  }).join("");
  const outcomeCell = (outcome, match) => {
    if (match.status === "finished") return `<span class="scenario-result actual">Resultado confirmado</span>`;
    if (outcome === 1) return `<span class="scenario-result draw">Empate</span>`;
    const home = outcome === 0;
    const label = home ? `${nameOf(match.homeTeam)} vence` : `${nameOf(match.awayTeam)} vence`;
    const isVasco = /vasco/i.test(label);
    return `<span class="scenario-result ${home ? "win" : "lose"}">${esc(label)}${isVasco ? " · Vasco" : ""}</span>`;
  };
  const positionCell = result => `<td><span class="scenario-position${result.uncertain ? " uncertain" : ""}">${esc(result.label)}</span></td>`;
  const body = matrix.rows.map(scenario => `<tr>${scenario.outcomes.map((outcome, index) => `<td>${outcomeCell(outcome, matrix.matches[index])}</td>`).join("")}${positionCell(scenario.vascoPosition)}${positionCell(scenario.seventh)}${positionCell(scenario.eighth)}</tr>`).join("");
  $("scenario-summary").innerHTML = `<strong>${matrix.total.toLocaleString("pt-BR")} combinações</strong> · ${esc(roundLabel)} · ${matrix.matches.length} jogos com impacto · resultados recalculados no navegador`;
  $("scenarios").innerHTML = `<table class="scenario-table"><thead><tr>${columns}<th class="rank-head vasco-rank-head">Vasco<small>posição projetada</small></th><th class="rank-head">7º<small>zona projetada</small></th><th class="rank-head second">8º<small>posição projetada</small></th></tr></thead><tbody>${body}</tbody></table>`;
  $("scenario-legend").hidden = false;
  const pagination = $("scenario-pagination");
  pagination.hidden = matrix.pageCount <= 1;
  $("scenario-prev").disabled = matrix.page <= 1;
  $("scenario-next").disabled = matrix.page >= matrix.pageCount;
  $("scenario-page-label").textContent = `Página ${matrix.page} de ${matrix.pageCount} · exibindo ${matrix.rows.length} combinações`;
  $("scenario-date").textContent = state.scenarios.updatedAt ? `Dados recebidos em ${dateTime(new Date(state.scenarios.updatedAt).toISOString())}${state.scenarios.stale ? " · usando cópia em cache" : ""}.` : "";
}

function newsTabActive() { return $("news-view").classList.contains("active") || $("home").classList.contains("active"); }

function bindNewsImages(root) {
  root.querySelectorAll("[data-news-image]").forEach(image => image.addEventListener("error", () => {
    const placeholder = document.createElement("div");
    placeholder.className = `${image.className} news-image-empty`;
    placeholder.setAttribute("role", "img");
    placeholder.setAttribute("aria-label", "Imagem não disponível");
    placeholder.textContent = "Imagem não disponível";
    image.replaceWith(placeholder);
  }, { once: true }));
}

function renderNews() {
  $("news-content").innerHTML = renderNewsPortal(newsPayload, selectedNewsCategory);
  $("news-content").querySelectorAll("[data-news-category]").forEach(button => button.addEventListener("click", () => {
    selectedNewsCategory = button.dataset.newsCategory;
    renderNews();
  }));
  bindNewsImages($("news-content"));
  renderHomeNews();
}

function scheduleNewsRefresh() {
  clearTimeout(newsRefreshTimer);
  if (!newsTabActive()) return;
  const delay = newsLoadedAt
    ? Math.max(1_000, 15 * 60_000 - (Date.now() - newsLoadedAt))
    : newsRetryAt > Date.now() ? newsRetryAt - Date.now() : 0;
  if (!delay) return;
  newsRefreshTimer = setTimeout(() => {
    if (document.visibilityState === "visible" && newsTabActive()) loadNews(true);
    else scheduleNewsRefresh();
  }, delay);
}

async function loadNews(force = false) {
  if (newsLoading || !newsTabActive()) return;
  if (!force && newsPayload && Date.now() - newsLoadedAt < 15 * 60_000) {
    scheduleNewsRefresh();
    return;
  }
  if (newsRetryAt > Date.now() && !newsPayload) return;
  newsLoading = true;
  if (!newsPayload) $("news-content").innerHTML = '<div class="news-empty">Carregando notícias do Vasco…</div>';
  $("news-notice").textContent = "Buscando manchetes públicas do ge…";
  try {
    newsPayload = await request("/api/news");
    newsLoadedAt = Date.now();
    newsRetryAt = 0;
    renderNews();
    const updated = newsPayload.updatedAt ? formatNewsDate(new Date(newsPayload.updatedAt).toISOString()) : "horário indisponível";
    $("news-updated").textContent = `ge · cache atualizado ${updated}`;
    $("news-notice").textContent = newsPayload.warning || (newsPayload.stale ? "Fonte indisponível; exibindo a última cópia recebida." : "Manchetes filtradas para o Vasco. Abra o link para ler cada matéria na fonte original.");
    $("news-notice").className = `news-notice${newsPayload.stale ? " warning" : ""}`;
  } catch (error) {
    newsRetryAt = Date.now() + 60_000;
    $("news-notice").textContent = newsPayload ? `${error.message} Mantendo a última atualização carregada.` : `${error.message} Você poderá tentar novamente em um minuto.`;
    $("news-notice").className = "news-notice error";
    if (!newsPayload) {
      newsPayload = { data: [], error: error.message };
      renderNews();
      newsPayload = null;
    }
  } finally {
    newsLoading = false;
    scheduleNewsRefresh();
  }
}

async function loadNewsArticle(slug) {
  const content = $("news-article-content");
  content.innerHTML = '<div class="news-empty">Carregando notícia…</div>';
  try {
    const payload = await request("/api/news");
    const item = findNewsArticle(payload.data, slug);
    content.innerHTML = renderNewsArticle(item);
    if (item) {
      document.title = `${item.title} | VASCO EM FOCO`;
      document.querySelector('meta[name="description"]').content = item.description || `${item.title} — notícia do Vasco, publicada por ${item.source || "ge"}.`;
      bindNewsImages(content);
    }
  } catch {
    content.innerHTML = renderNewsArticle(null, "O serviço de notícias está temporariamente indisponível. Tente novamente ou volte ao portal.");
  }
  content.querySelector("[data-news-article-retry]")?.addEventListener("click", () => loadNewsArticle(slug));
}

function bindStatisticsImages(root) {
  root.querySelectorAll("[data-stat-photo]").forEach(image => image.addEventListener("error", () => {
    const fallback = document.createElement("span");
    fallback.className = `${image.className} photo-placeholder`;
    fallback.setAttribute("role", "img");
    fallback.setAttribute("aria-label", "Foto não disponível");
    fallback.textContent = "V";
    image.replaceWith(fallback);
  }, { once: true }));
}

function positionText(player) { return player?.detailedPosition || player?.position || ""; }
function playerTeamText(player) { return player?.team?.name || player?.team?.shortName || ""; }
function renderFilteredStatistics() {
  if (!activeStatisticsSource || !activeStatisticsKey) return;
  const name = $("stats-filter-name").value.trim().toLocaleLowerCase("pt-BR");
  const team = $("stats-filter-team").value;
  const position = $("stats-filter-position").value;
  const rows = filterPlayerRows(activeStatisticsRows, { name, team, position, squad: activeStatisticsKey === "squad" });
  const content = $("statistics-content");
  content.innerHTML = activeStatisticsKey === "squad"
    ? renderSquad(activeStatisticsSource.payload, rows)
    : renderRanking(activeStatisticsSource.payload, PLAYER_RANKINGS.find(ranking => ranking.key === activeStatisticsKey), rows);
  bindStatisticsImages(content);
  if (!rows.length) content.innerHTML = '<div class="stats-empty">Nenhum jogador corresponde aos filtros selecionados.</div>';
  const hasPositions = activeStatisticsRows.some(row => positionText(activeStatisticsKey === "squad" ? row : row?.player));
  $("stats-filter-position").disabled = !hasPositions;
  $("stats-filter-note").textContent = hasPositions ? `${rows.length} de ${activeStatisticsRows.length} jogadores` : "A API não fornece posição neste ranking; este filtro fica indisponível sem consultar jogadores individualmente.";
}

function prepareStatisticsFilters(key, entry) {
  const filters = $("statistics-filters");
  filters.hidden = false;
  activeStatisticsSource = entry;
  activeStatisticsRows = (Array.isArray(entry.payload.data) ? entry.payload.data : []).map(row => {
    if (key === "squad" || !row?.team) return row;
    const crestUrl = row.team.crestUrl || teamLogoById(row.team.id);
    return crestUrl ? { ...row, team: { ...row.team, crestUrl } } : row;
  });
  const teams = [...new Set(activeStatisticsRows.map(row => playerTeamText(key === "squad" ? { team: row.team } : row)).filter(Boolean))].sort((a,b) => a.localeCompare(b,"pt-BR"));
  const positions = [...new Set(activeStatisticsRows.map(row => positionText(key === "squad" ? row : row?.player)).filter(Boolean))].sort();
  $("stats-filter-team").innerHTML = '<option value="">Todos os clubes</option>' + teams.map(value => `<option value="${esc(value)}">${esc(value)}</option>`).join("");
  $("stats-filter-position").innerHTML = '<option value="">Todas as posições</option>' + positions.map(value => `<option value="${esc(value)}">${esc(positionLabel(value))}</option>`).join("");
  $("stats-filter-name").value = "";
  renderFilteredStatistics();
}

function bindComparator() {
  const players = collectComparablePlayers([...statisticsCache.values()]);
  const content = $("statistics-content");
  content.innerHTML = renderComparator(players);
  const first = $("compare-player-a"), second = $("compare-player-b"), button = $("compare-submit");
  if (!first || !second || !button) return;
  if (players.length > 1) second.selectedIndex = 1;
  button.addEventListener("click", () => {
    $("comparison-output").innerHTML = renderComparison(players, first.value, second.value);
    bindStatisticsImages($("comparison-output"));
  });
}

function paintStatistics(key, entry) {
  const filters = $("statistics-filters");
  if (key === "compare") {
    filters.hidden = true;
    bindComparator();
  } else {
    prepareStatisticsFilters(key, entry);
  }
  const content = $("statistics-content");
  bindStatisticsImages(content);
  const updatedAt = entry.payload.updatedAt ? new Date(entry.payload.updatedAt) : new Date(entry.loadedAt);
  const updatedLabel = Number.isFinite(updatedAt.getTime())
    ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(updatedAt)
    : "horário indisponível";
  $("statistics-notice").textContent = `${key === "squad" ? "Elenco do Vasco" : "Ranking"} · temporada 2026 · cache de 24 horas · recebido em ${updatedLabel}${entry.payload.stale ? " · cópia anterior" : ""}`;
  $("statistics-notice").className = `statistics-notice${entry.payload.stale ? " warning" : ""}`;
}

async function loadStatistics(key) {
  const validKey = key === "compare" || key === "squad" || PLAYER_RANKINGS.some(ranking => ranking.key === key);
  if (!validKey) return;
  activeStatisticsKey = key;
  document.querySelectorAll("[data-stat-choice]").forEach(button => button.classList.toggle("active", button.dataset.statChoice === key));
  if (key === "compare") {
    paintStatistics("compare", { payload: {}, loadedAt: Date.now() });
    $("statistics-notice").textContent = "Comparador local · somente estatísticas da temporada 2026 já carregadas · nenhuma consulta adicional.";
    $("statistics-notice").className = "statistics-notice";
    return;
  }
  const cached = statisticsCache.get(key);
  if (cached && Date.now() - cached.loadedAt < 24 * 60 * 60_000) {
    paintStatistics(key, cached);
    return;
  }
  if (statisticsInflight.has(key)) return statisticsInflight.get(key);
  $("statistics-content").innerHTML = '<div class="stats-loading"><span class="stats-spinner"></span> Carregando dados da temporada 2026…</div>';
  $("statistics-notice").textContent = "Consultando somente a seleção solicitada…";
  $("statistics-notice").className = "statistics-notice";
  const endpoint = key === "squad" ? "/api/teams/vasco/squad" : `/api/statistics/${encodeURIComponent(key)}`;
  const pending = (async () => {
    try {
      const payload = await request(endpoint);
      const entry = { payload, loadedAt: Date.now() };
      statisticsCache.set(key, entry);
      if (activeStatisticsKey === key) paintStatistics(key, entry);
    } catch (error) {
      if (activeStatisticsKey === key) {
        $("statistics-content").innerHTML = `<div class="stats-error">${esc(error.message)}<button class="stats-retry" type="button" data-stat-retry="${esc(key)}">Tentar novamente</button></div>`;
        $("statistics-notice").textContent = "Os dados desta seleção não puderam ser carregados.";
        $("statistics-notice").className = "statistics-notice warning";
        $("statistics-content").querySelector("[data-stat-retry]")?.addEventListener("click", () => loadStatistics(key));
      }
    } finally {
      statisticsInflight.delete(key);
    }
  })();
  statisticsInflight.set(key, pending);
  return pending;
}

async function loadPlayerProfile(id) {
  const content = $("player-profile-content");
  try {
    const payload = await request(`/api/players/${encodeURIComponent(id)}`);
    content.innerHTML = renderPlayerProfile(payload);
    bindStatisticsImages(content);
    const name = payload?.data?.player?.name || payload?.data?.name || payload?.player?.name;
    if (name) {
      document.title = `${name} | VASCO EM FOCO`;
      document.querySelector('meta[name="description"]').content = `Perfil e estatísticas de ${name} na temporada 2026.`;
    }
  } catch (error) {
    content.innerHTML = `<div class="player-profile-error"><p class="eyebrow">PERFIL DO JOGADOR</p><h2>Não foi possível carregar este perfil</h2><p>${esc(error.message)}</p><button class="stats-retry" id="player-profile-retry" type="button">Tentar novamente</button><p><a class="news-back-link" href="/#statistics-view">Voltar para Estatísticas</a></p></div>`;
    $("player-profile-retry").addEventListener("click", () => loadPlayerProfile(id));
  }
}

function renderAll() {
  if (state.standings) renderStandings();
  if (state.next) renderMatchCards(dataRows(state.next), $("matches"), "Nenhum jogo próximo foi retornado pela API.");
  if (state.recent) renderResults();
  renderScenarios();
  renderHomeDashboard();
}

async function loadStatus() {
  const status = await request("/api/status");
  state.season = status.season;
  $("season-label").textContent = status.season;
  document.querySelectorAll(".season-short").forEach(node => node.textContent = status.season);
  if (!status.configured) setConnection(false, "API não configurada");
}

async function loadInitial() {
  setNotice("Carregando os dados publicados pela API…");
  const results = await Promise.allSettled([
    loadStatus(),
    request("/api/standings").then(data => { state.standings = data; state.apiConnected = true; }),
    request("/api/teams").then(data => { state.teams = dataRows(data); state.apiConnected = true; }),
    request("/api/matches/next").then(data => { state.next = data; state.apiConnected = true; }),
    request("/api/matches/recent").then(data => { state.recent = data; state.apiConnected = true; }),
    request("/api/scenarios").then(data => { state.scenarios = data; state.apiConnected = true; }),
  ]);
  const errors = results.filter(result => result.status === "rejected").map(result => result.reason.message);
  const staleSections = [state.standings, state.next, state.recent, state.scenarios].filter(payload => payload?.stale).length;
  renderAll();
  if (state.apiConnected) {
    setConnection(true, "Fonte RapidAPI disponível");
    setNotice(errors.length ? "Alguns dados não puderam ser atualizados; as seções disponíveis continuam visíveis." : staleSections ? "Proteção de consumo ou indisponibilidade do provedor: exibindo cópias em cache que podem estar desatualizadas." : "Dados carregados. A atualização automática respeita o cache e os limites da RapidAPI.", errors.length || staleSections ? "" : "success");
  } else {
    setConnection(false, "Dados indisponíveis");
    setNotice(errors[0] || "A API não está disponível neste momento.", "error");
    showSectionErrors(errors[0] || "Dados temporariamente indisponíveis.");
  }
}

function showSectionErrors(message) {
  if (!state.standings) $("table").innerHTML = `<tr><td colspan="11" class="loading">${esc(message)}</td></tr>`;
  if (!state.next) $("matches").innerHTML = `<div class="loading">${esc(message)}</div>`;
  if (!state.recent) $("results").innerHTML = `<div class="loading">${esc(message)}</div>`;
  if (!state.scenarios) $("scenarios").innerHTML = `<div class="loading">${esc(message)}</div>`;
}

async function manualRefresh() {
  const button = $("refresh");
  button.disabled = true;
  button.textContent = "Atualizando…";
  setNotice("Solicitando atualização ao servidor…");
  try {
    const refreshResult = await request("/api/refresh", { method: "POST" });
    await loadInitial();
    if (refreshResult.warning) setNotice(refreshResult.warning, refreshResult.stale ? "" : "success");
  } catch (error) {
    setNotice(error.message, "error");
  } finally {
    button.disabled = false;
    button.textContent = "↻ Atualizar";
    scheduleAutoRefresh();
  }
}

function activateView(viewId) {
  document.querySelectorAll(".site-tab").forEach(tab => tab.classList.toggle("active", tab.dataset.view === viewId));
  document.querySelectorAll(".tab-view").forEach(view => view.classList.toggle("active", view.id === viewId));
  if (viewId === "news-view" || viewId === "home") loadNews();
  else clearTimeout(newsRefreshTimer);
}

document.querySelectorAll(".site-tab").forEach(button => button.addEventListener("click", () => {
  activateView(button.dataset.view);
}));
document.querySelectorAll("[data-home-view]").forEach(button => button.addEventListener("click", () => activateView(button.dataset.homeView)));
document.querySelectorAll("[data-results-mode]").forEach(button => button.addEventListener("click", () => {
  resultsMode = button.dataset.resultsMode === "round" ? "round" : "date";
  renderResults();
}));
document.querySelectorAll("[data-stat-choice]").forEach(button => button.addEventListener("click", () => loadStatistics(button.dataset.statChoice)));
$("stats-filter-name").addEventListener("input", renderFilteredStatistics);
$("stats-filter-team").addEventListener("change", renderFilteredStatistics);
$("stats-filter-position").addEventListener("change", renderFilteredStatistics);
$("stats-filter-clear").addEventListener("click", () => {
  $("stats-filter-name").value = "";
  $("stats-filter-team").value = "";
  $("stats-filter-position").value = "";
  renderFilteredStatistics();
});
$("history-content").innerHTML = renderVascoHistory();
const requestedView = location.hash.slice(1);
if (["home", "table-view", "results-view", "scenarios-view", "news-view", "statistics-view", "history-view"].includes(requestedView)) {
  document.querySelectorAll(".site-tab").forEach(tab => tab.classList.toggle("active", tab.dataset.view === requestedView));
  document.querySelectorAll(".tab-view").forEach(view => view.classList.toggle("active", view.id === requestedView));
  if (requestedView === "news-view") loadNews();
}
$("refresh").addEventListener("click", manualRefresh);
$("scenario-prev").addEventListener("click", () => { state.scenarioPage = Math.max(1, state.scenarioPage - 1); renderScenarios(); });
$("scenario-next").addEventListener("click", () => { state.scenarioPage += 1; renderScenarios(); });

if (newsStorySlug) loadNewsArticle(newsStorySlug);
else if (playerProfileId) loadPlayerProfile(playerProfileId);
else loadInitial().then(() => { if (newsTabActive()) loadNews(); }).catch(error => {
  setConnection(false, "Dados indisponíveis");
  setNotice(error.message, "error");
  showSectionErrors(error.message);
}).finally(scheduleAutoRefresh);

// O servidor decide se o cache expirou; as consultas do navegador não atingem a RapidAPI diretamente.
setInterval(tickMatchClocks, 1000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (newsStorySlug || playerProfileId) return;
  tickMatchClocks();
  clearTimeout(autoRefreshTimer);
  loadInitial().catch(error => setNotice(error.message, "error")).finally(scheduleAutoRefresh);
  if (newsTabActive()) loadNews();
});
