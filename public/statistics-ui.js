const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

export const PLAYER_RANKINGS = Object.freeze([
  { key: "scorers", label: "Artilheiros", metric: "Gols", field: "goals", decimals: 0 },
  { key: "assists", label: "Assistências", metric: "Assistências", field: "assists", decimals: 0 },
  { key: "xg", label: "Gols esperados (xG)", metric: "xG", field: "expectedGoals", decimals: 2 },
  { key: "xa", label: "Assistências esperadas (xA)", metric: "xA", field: "expectedAssists", decimals: 2 },
  { key: "shots", label: "Finalizações", metric: "Finalizações", field: "shots", decimals: 0 },
  { key: "keyPasses", label: "Passes decisivos", metric: "Passes decisivos", field: "keyPasses", decimals: 0 },
  { key: "tackles", label: "Desarmes", metric: "Desarmes ganhos", field: "tacklesWon", decimals: 0 },
  { key: "saves", label: "Defesas", metric: "Defesas", field: "saves", decimals: 0 },
  { key: "cards", label: "Cartões", metric: "Pontos disciplinares", field: "cardPoints", decimals: 0 },
]);

const POSITION_GROUPS = [
  { key: "goalkeeper", label: "Goleiros" },
  { key: "defender", label: "Defensores" },
  { key: "midfielder", label: "Meio-campistas" },
  { key: "forward", label: "Atacantes" },
];
const POSITION_LABELS = { GK: "Goleiro", RB: "Lateral-direito", LB: "Lateral-esquerdo", CB: "Zagueiro", WB: "Ala", DM: "Volante", CM: "Meio-campista", AM: "Meia ofensivo", RW: "Ponta direita", LW: "Ponta esquerda", ST: "Centroavante", SS: "Segundo atacante", CF: "Centroavante" };

function photoMarkup(url, name, className = "stat-player-photo") {
  if (!url || !/^https:\/\//i.test(String(url))) return `<span class="${className} photo-placeholder" role="img" aria-label="Foto não disponível"><span>V</span></span>`;
  return `<img class="${className}" src="${esc(url)}" alt="Foto de ${esc(name)}" loading="lazy" referrerpolicy="no-referrer" data-stat-photo>`;
}

function statValue(item, definition) {
  const value = item?.value ?? item?.stats?.[definition.field];
  const number = Number(value);
  if (value == null || value === "" || !Number.isFinite(number)) return "—";
  return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: definition.decimals, maximumFractionDigits: definition.decimals }).format(number);
}

function rankCard(item, index, definition) {
  const rank = Number.isInteger(Number(item?.rank)) && Number(item.rank) > 0 ? Number(item.rank) : index + 1;
  const name = item?.player?.name || "Nome não informado pela API";
  const teamName = item?.team?.shortName || item?.team?.name || "Clube não informado";
  const secondary = definition.key === "cards"
    ? [item?.stats?.yellowCards == null ? null : `${esc(item.stats.yellowCards)} amarelos`, item?.stats?.redCards == null ? null : `${esc(item.stats.redCards)} vermelhos`].filter(Boolean).join(" · ")
    : item?.stats?.appearances == null ? "" : `${esc(item.stats.appearances)} jogos`;
  const crest = item?.team?.crestUrl && /^https:\/\//i.test(item.team.crestUrl)
    ? `<img class="stat-team-crest" src="${esc(item.team.crestUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : "";
  return `<article class="ranking-card${rank <= 3 ? ` podium podium-${rank}` : ""}"><span class="ranking-position">${rank}</span>${photoMarkup(item?.player?.photoUrl, name)}<div class="ranking-player"><strong>${esc(name)}</strong><span>${crest}${esc(teamName)}</span>${secondary ? `<small>${secondary}</small>` : ""}</div><div class="ranking-value"><strong>${esc(statValue(item, definition))}</strong><span>${esc(definition.metric)}</span></div></article>`;
}

export function renderRanking(payload, definition) {
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  if (!rows.length) return `<div class="stats-empty">${esc(payload?.error || "A API não retornou dados para este ranking na temporada 2026.")}</div>`;
  return `<div class="ranking-list">${rows.map((item, index) => rankCard(item, index, definition)).join("")}</div>`;
}

function playerPosition(player) {
  if (POSITION_GROUPS.some(group => group.key === player?.position)) return player.position;
  const code = String(player?.detailedPosition || "").toUpperCase();
  if (code === "GK") return "goalkeeper";
  if (["RB", "LB", "CB", "WB"].includes(code)) return "defender";
  if (["DM", "CM", "AM"].includes(code)) return "midfielder";
  if (["RW", "LW", "ST", "SS", "CF"].includes(code)) return "forward";
  return null;
}

function squadCard(player) {
  const name = player?.name || "Nome não informado pela API";
  const number = Number(player?.shirtNumber);
  const shirt = Number.isInteger(number) && number > 0 ? number : "—";
  const age = Number.isInteger(Number(player?.age)) && Number(player.age) > 0 ? `${Number(player.age)} anos` : "Idade não informada";
  const nationality = player?.nationality?.name || "Nacionalidade não informada";
  const rawPosition = player?.detailedPosition || player?.position;
  const position = POSITION_LABELS[String(rawPosition || "").toUpperCase()] || POSITION_GROUPS.find(group => group.key === rawPosition)?.label || "Posição não informada";
  return `<article class="squad-player-card">${photoMarkup(player?.photoUrl, name, "squad-player-photo")}<div class="squad-player-info"><h4>${esc(name)}</h4><p><span class="squad-shirt">${esc(shirt)}</span><span>${esc(position)}</span></p><small>${esc(age)} · ${esc(nationality)}</small></div></article>`;
}

export function renderSquad(payload) {
  const players = Array.isArray(payload?.data) ? payload.data : [];
  if (!players.length) return `<div class="stats-empty">${esc(payload?.error || "A API não retornou o elenco do Vasco para a temporada 2026.")}</div>`;
  const groups = POSITION_GROUPS.map(group => {
    const members = players.filter(player => playerPosition(player) === group.key);
    return `<section class="squad-group"><header><h3>${group.label}</h3><span>${members.length}</span></header>${members.length ? `<div class="squad-grid">${members.map(squadCard).join("")}</div>` : '<p class="stats-empty-inline">Nenhum atleta informado pela API neste grupo.</p>'}</section>`;
  }).join("");
  const unclassified = players.filter(player => !playerPosition(player));
  const unknownGroup = unclassified.length
    ? `<section class="squad-group"><header><h3>Posição não informada</h3><span>${unclassified.length}</span></header><div class="squad-grid">${unclassified.map(squadCard).join("")}</div></section>`
    : "";
  return `${groups}${unknownGroup}`;
}
