import { getZoneInfo } from "./standings-ui.js";
import { normalizeMatchStatus } from "./match-clock.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const nameOf = team => team?.name || team?.shortName || "Clube";
const isVasco = team => /vasco/i.test(`${team?.name || ""} ${team?.shortName || ""} ${team?.slug || ""}`);

export function getCompetitionProjection(position) {
  const rank = Number(position);
  if (!Number.isInteger(rank) || rank < 1 || rank > 20) return null;
  if (rank <= 5) return { competition: "Copa Libertadores", range: "1º–5º" };
  if (rank <= 7) return { competition: "Pré-Libertadores", range: "6º–7º" };
  if (rank <= 13) return { competition: "Copa Sul-Americana", range: "8º–13º" };
  if (rank <= 16) return { competition: "Fora da zona continental", range: "14º–16º" };
  return { competition: "Zona de rebaixamento", range: "17º–20º" };
}

export function summarizeVascoStandings(payload) {
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  const vasco = rows.find(row => isVasco(row?.team));
  if (!vasco) return null;
  const cut = rows.filter(row => ["direct", "qualifiers"].includes(getZoneInfo(row?.zone).key))
    .sort((a, b) => Number(b.position) - Number(a.position))[0];
  const insideZone = cut && Number(vasco.position) <= Number(cut.position);
  const gap = cut && !insideZone ? Math.max(0, Number(cut.points) - Number(vasco.points)) : null;
  const projection = getCompetitionProjection(vasco.position);
  return {
    position: vasco.position,
    points: vasco.points,
    won: vasco.won,
    drawn: vasco.drawn,
    lost: vasco.lost,
    zone: getZoneInfo(vasco.zone).label,
    competition: projection?.competition ?? null,
    positionRange: projection?.range ?? null,
    cutPosition: cut?.position ?? null,
    insideZone: Boolean(insideZone),
    gap: Number.isFinite(gap) ? gap : null,
  };
}

function isVascoMatch(match) {
  return isVasco(match?.homeTeam) || isVasco(match?.awayTeam);
}

export function findVascoNextMatch(payload, now = Date.now()) {
  // This helper receives the server's /api/matches/next response, not the full match archive.
  const matches = (Array.isArray(payload?.data) ? payload.data : []).filter(match => {
    const status = normalizeMatchStatus(match?.status);
    return isVascoMatch(match) && !["finished", "cancelled", "postponed"].includes(status);
  });
  const live = matches.find(match => ["live", "halftime"].includes(normalizeMatchStatus(match?.status)));
  if (live) return live;
  const future = matches.filter(match => {
    const kickoff = Date.parse(match?.kickoff || "");
    return Number.isFinite(kickoff) && kickoff >= now;
  }).sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
  if (future.length) return future[0];
  const scheduledWithoutDate = matches.find(match => {
    const hasExplicitStatus = match?.status != null && String(match.status).trim() !== "";
    const status = normalizeMatchStatus(match?.status);
    const hasNoValidKickoff = !Number.isFinite(Date.parse(match?.kickoff || ""));
    return hasExplicitStatus && hasNoValidKickoff && ["scheduled", "upcoming", "not_started", "pending"].includes(status);
  });
  return scheduledWithoutDate || null;
}

export function selectVascoRecentResults(payload, season) {
  return (Array.isArray(payload?.data) ? payload.data : [])
    .filter(match => match?.status === "finished" && String(match?.season) === String(season) && isVascoMatch(match))
    .sort((a, b) => {
      const first = Date.parse(a?.kickoff || ""), second = Date.parse(b?.kickoff || "");
      if (!Number.isFinite(first)) return Number.isFinite(second) ? 1 : 0;
      if (!Number.isFinite(second)) return -1;
      return second - first;
    })
    .slice(0, 3);
}

function teamMarkup(team, away, logoForId) {
  const crest = team?.crestUrl || logoForId?.(team?.id) || "";
  const image = /^https:\/\//i.test(crest) ? `<img src="${esc(crest)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : "";
  return `<span class="home-team${away ? " away" : ""}">${away ? "" : image}<strong>${esc(nameOf(team))}</strong>${away ? image : ""}</span>`;
}

function formattedDate(value) {
  const timestamp = Date.parse(value || "");
  if (!Number.isFinite(timestamp)) return "Data e horário não informados";
  return new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(timestamp) + " · Brasília";
}

export function renderHomeNextMatch(match, logoForId = () => "") {
  if (!match) return '<div class="home-empty">A API não retornou um próximo compromisso do Vasco.</div>';
  const status = normalizeMatchStatus(match.status);
  const statusText = status === "live" ? "Ao vivo" : status === "halftime" ? "Intervalo" : status === "postponed" ? "Adiado" : status === "cancelled" ? "Cancelado" : "Próximo compromisso";
  const round = match.round == null ? "Rodada não informada" : `Rodada ${match.round}`;
  const venue = match.venue ? `<span>${esc(match.venue)}</span>` : "";
  const score = match?.score?.home != null && match?.score?.away != null ? `${esc(match.score.home)} : ${esc(match.score.away)}` : "VS";
  return `<article class="home-fixture-card"><div class="home-fixture-meta"><span class="home-fixture-status${["live", "halftime"].includes(status) ? " live" : ""}">${esc(statusText)}</span><span>${esc(round)}</span></div><div class="home-fixture-teams">${teamMarkup(match.homeTeam, false, logoForId)}<strong class="home-fixture-score">${score}</strong>${teamMarkup(match.awayTeam, true, logoForId)}</div><div class="home-fixture-details"><time datetime="${esc(match.kickoff || "")}">${esc(formattedDate(match.kickoff))}</time>${venue}</div></article>`;
}

function resultOutcome(match) {
  const rawHome = match?.score?.home, rawAway = match?.score?.away;
  if (rawHome == null || rawAway == null || rawHome === "" || rawAway === "") return { label: "Placar indisponível", kind: "unknown" };
  const homeScore = Number(rawHome), awayScore = Number(rawAway);
  if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) return { label: "Placar indisponível", kind: "unknown" };
  const vascoHome = isVasco(match.homeTeam);
  const vascoScore = vascoHome ? homeScore : awayScore;
  const opponentScore = vascoHome ? awayScore : homeScore;
  return vascoScore === opponentScore ? { label: "Empate", kind: "draw" }
    : vascoScore > opponentScore ? { label: "Vitória", kind: "win" }
      : { label: "Derrota", kind: "loss" };
}

export function renderHomeRecentResults(payload, season, logoForId = () => "") {
  const matches = selectVascoRecentResults(payload, season);
  if (!matches.length) return '<p class="home-empty">Ainda não há resultados do Vasco disponíveis para esta temporada.</p>';
  return `<div class="home-results-list">${matches.map(match => {
    const outcome = resultOutcome(match);
    const date = Date.parse(match?.kickoff || "");
    const dateLabel = Number.isFinite(date) ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" }).format(date) : "Data não informada";
    return `<article class="home-result"><time datetime="${esc(match.kickoff || "")}">${esc(dateLabel)}</time><div class="home-result-teams">${teamMarkup(match.homeTeam, false, logoForId)}<strong>${match?.score?.home == null ? "–" : esc(match.score.home)} : ${match?.score?.away == null ? "–" : esc(match.score.away)}</strong>${teamMarkup(match.awayTeam, true, logoForId)}</div><span class="home-result-outcome ${outcome.kind}">${esc(outcome.label)}</span></article>`;
  }).join("")}</div>`;
}
