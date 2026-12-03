const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

function playerName(entry) {
  return entry?.player?.name || "Nome não informado";
}

function lineupSide(team, lineup, sideLabel) {
  const name = team?.shortName || team?.name || sideLabel;
  const starters = Array.isArray(lineup?.starting) ? lineup.starting : [];
  const bench = Array.isArray(lineup?.bench) ? lineup.bench : [];
  const formation = typeof lineup?.formation === "string" ? lineup.formation : "";
  const counts = formation.split("-").map(Number);
  const validFormation = counts.length >= 3 && counts.every(count => Number.isInteger(count) && count > 0) && counts.reduce((sum, count) => sum + count, 0) === 10;
  let pitch = `<div class="lineup-unavailable">A escalação de ${esc(name)} ainda não está disponível na API.</div>`;

  if (starters.length === 11 && validFormation) {
    let offset = 1;
    const lines = counts.map(count => {
      const players = starters.slice(offset, offset + count);
      offset += count;
      return `<div class="lineup-row" style="--players:${count}">${players.map(player => `<div class="lineup-player" title="${esc(playerName(player))} · ${esc(player?.position || "Posição não informada")}"><span class="lineup-shirt">${player?.shirtNumber == null ? "—" : esc(player.shirtNumber)}</span><span class="lineup-player-name">${esc(playerName(player))}</span><span class="lineup-player-position">${esc(player?.position || "—")}</span></div>`).join("")}</div>`;
    });
    const goalkeeper = starters[0];
    pitch = `<div class="lineup-field" role="img" aria-label="Campo tático de ${esc(name)}, formação ${esc(formation)}"><div class="lineup-center-circle"></div><div class="lineup-goalkeeper"><div class="lineup-player" title="${esc(playerName(goalkeeper))} · ${esc(goalkeeper?.position || "Posição não informada")}"><span class="lineup-shirt">${goalkeeper?.shirtNumber == null ? "—" : esc(goalkeeper.shirtNumber)}</span><span class="lineup-player-name">${esc(playerName(goalkeeper))}</span><span class="lineup-player-position">${esc(goalkeeper?.position || "—")}</span></div></div>${lines.join("")}</div>`;
  }

  const reserves = bench.length
    ? `<ul class="lineup-bench-list">${bench.map(player => `<li><span class="lineup-bench-number">${player?.shirtNumber == null ? "—" : esc(player.shirtNumber)}</span><span>${esc(playerName(player))}</span><small>${esc(player?.position || "—")}</small></li>`).join("")}</ul>`
    : `<p class="lineup-unavailable">Reservas ainda não disponíveis na API.</p>`;

  return `<section class="lineup-team"><div class="lineup-team-head"><div><p class="lineup-side-label">${esc(sideLabel)}</p><h4>${esc(name)}</h4></div><span>${formation ? `Formação ${esc(formation)}` : "Formação não informada"}</span></div>${pitch}<div class="lineup-bench"><h5>Reservas <span>${bench.length}</span></h5>${reserves}</div></section>`;
}

export function renderLineupDetails(payload, fallback = {}) {
  const match = payload?.data;
  if (!match || typeof match !== "object") return `<div class="lineup-message">A escalação ainda não está disponível na API.</div>`;
  const lineups = match.lineups || {};
  const haveAny = ["home", "away"].some(side => Array.isArray(lineups[side]?.starting) && lineups[side].starting.length > 0);
  if (!haveAny) return `<div class="lineup-message">A escalação desta partida ainda não foi disponibilizada pela API.</div>`;
  const home = match.homeTeam || fallback.homeTeam || {};
  const away = match.awayTeam || fallback.awayTeam || {};
  return `<div class="lineup-content"><p class="lineup-availability">Dados de escalação disponíveis na API. A fonte não informa se foram confirmados oficialmente.</p><div class="lineup-teams">${lineupSide(home, lineups.home, "Mandante")}${lineupSide(away, lineups.away, "Visitante")}</div></div>`;
}
