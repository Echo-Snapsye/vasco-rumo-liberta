import { buildScenarioPage } from "/scenario-engine.js";
import { buildZoneLegend, getFormResults, getZoneInfo } from "/standings-ui.js?v=zone-form-fix-1";

const $ = id => document.getElementById(id);
const state = { season: "2026", teams: [], standings: null, next: null, recent: null, scenarios: null, scenarioPage: 1, apiConnected: false };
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
  const status = String(match?.status || "scheduled").toLowerCase();
  if (status === "live" || status === "halftime") return "● AO VIVO";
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

function renderMatchCards(matches, target, emptyText) {
  if (!matches.length) {
    target.innerHTML = `<div class="loading">${esc(emptyText)}</div>`;
    return;
  }
  target.innerHTML = matches.map(match => {
    const date = dateTime(match.kickoff);
    const status = statusLabel(match);
    const round = match.round == null ? "Brasileirão Série A" : `RODADA ${match.round}`;
    const statusClass = status.includes("AO VIVO") ? "live" : "";
    return `<article class="match">
      <div class="match-top"><span>${esc(round)} · ${esc(date)}</span><span class="${statusClass}">${esc(status)}</span></div>
      <div class="teams">${renderTeam(match.homeTeam)}<span class="score">${esc(matchScore(match))}</span>${renderTeam(match.awayTeam, true)}</div>
      <div class="match-state">${esc(match.venue || "Brasileirão Série A")}</div>
    </article>`;
  }).join("");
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
  const vasco = rows.find(row => /vasco/i.test(nameOf(row.team)));
  if (vasco) {
    $("position").textContent = `${vasco.position}º`;
    $("points").textContent = String(vasco.points);
    $("record").textContent = `${vasco.won} V • ${vasco.drawn} E • ${vasco.lost} D`;
    $("zone").textContent = vasco.zone || "Faixa de classificação não informada pela API";
    const seventh = rows.find(row => Number(row.position) === 7);
    $("distance").textContent = seventh ? `${Math.max(0, Number(seventh.points) - Number(vasco.points))} pts` : "—";
  }
  const updated = state.standings.updatedAt ? new Date(state.standings.updatedAt) : null;
  $("table-date").textContent = updated ? `Tabela recebida em ${dateTime(updated.toISOString())}${state.standings.stale ? " · usando cópia em cache" : ""}.` : "";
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
  const body = matrix.rows.map(scenario => `<tr>${scenario.outcomes.map((outcome, index) => `<td>${outcomeCell(outcome, matrix.matches[index])}</td>`).join("")}${positionCell(scenario.seventh)}${positionCell(scenario.eighth)}</tr>`).join("");
  $("scenario-summary").innerHTML = `<strong>${matrix.total.toLocaleString("pt-BR")} combinações</strong> · ${esc(roundLabel)} · ${matrix.matches.length} jogos com impacto · resultados recalculados no navegador`;
  $("scenarios").innerHTML = `<table class="scenario-table"><thead><tr>${columns}<th class="rank-head">7º<small>posição projetada</small></th><th class="rank-head second">8º<small>posição projetada</small></th></tr></thead><tbody>${body}</tbody></table>`;
  const pagination = $("scenario-pagination");
  pagination.hidden = matrix.pageCount <= 1;
  $("scenario-prev").disabled = matrix.page <= 1;
  $("scenario-next").disabled = matrix.page >= matrix.pageCount;
  $("scenario-page-label").textContent = `Página ${matrix.page} de ${matrix.pageCount} · exibindo ${matrix.rows.length} combinações`;
  $("scenario-date").textContent = state.scenarios.updatedAt ? `Dados recebidos em ${dateTime(new Date(state.scenarios.updatedAt).toISOString())}${state.scenarios.stale ? " · usando cópia em cache" : ""}.` : "";
}

function renderAll() {
  if (state.standings) renderStandings();
  if (state.next) renderMatchCards(dataRows(state.next), $("matches"), "Nenhum jogo próximo foi retornado pela API.");
  if (state.recent) renderMatchCards(dataRows(state.recent), $("results"), "Nenhum resultado recente foi retornado pela API.");
  renderScenarios();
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
  renderAll();
  if (state.apiConnected) {
    setConnection(true, "Fonte RapidAPI disponível");
    setNotice(errors.length ? "Alguns dados não puderam ser atualizados; as seções disponíveis continuam visíveis." : "Dados carregados. A atualização automática respeita o cache e os limites da RapidAPI.", errors.length ? "" : "success");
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
    await request("/api/refresh", { method: "POST" });
    await loadInitial();
  } catch (error) {
    setNotice(error.message, "error");
  } finally {
    button.disabled = false;
    button.textContent = "↻ Atualizar";
  }
}

document.querySelectorAll(".site-tab").forEach(button => button.addEventListener("click", () => {
  document.querySelectorAll(".site-tab").forEach(tab => tab.classList.toggle("active", tab === button));
  document.querySelectorAll(".tab-view").forEach(view => view.classList.toggle("active", view.id === button.dataset.view));
}));
$("refresh").addEventListener("click", manualRefresh);
$("scenario-prev").addEventListener("click", () => { state.scenarioPage = Math.max(1, state.scenarioPage - 1); renderScenarios(); });
$("scenario-next").addEventListener("click", () => { state.scenarioPage += 1; renderScenarios(); });

loadInitial().catch(error => {
  setConnection(false, "Dados indisponíveis");
  setNotice(error.message, "error");
  showSectionErrors(error.message);
});

// O servidor decide se o cache expirou; as consultas do navegador não atingem a RapidAPI diretamente.
setInterval(() => {
  if (document.visibilityState === "visible") loadInitial().catch(error => setNotice(error.message, "error"));
}, 15 * 60_000);
