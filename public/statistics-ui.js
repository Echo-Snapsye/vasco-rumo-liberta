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
const POSITION_LABELS = { GK: "Goleiro", G: "Goleiro", RB: "Lateral-direito", LB: "Lateral-esquerdo", CB: "Zagueiro", WB: "Ala", DF: "Defensor", DEF: "Defensor", D: "Defensor", DM: "Volante", CM: "Meio-campista", MF: "Meio-campista", M: "Meio-campista", AM: "Meia ofensivo", RW: "Ponta direita", LW: "Ponta esquerda", ST: "Centroavante", SS: "Segundo atacante", CF: "Centroavante", FW: "Atacante", FWD: "Atacante", F: "Atacante" };
const POSITION_GROUP_LABELS = { goalkeeper: "Goleiro", defender: "Defensor", midfielder: "Meio-campista", forward: "Atacante" };
export function positionLabel(value) {
  const code = String(value || "");
  return POSITION_LABELS[code.toUpperCase()] || POSITION_GROUP_LABELS[code.toLowerCase()] || code || "Posição não informada";
}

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
  const vascoHighlight = /vasco/i.test(`${teamName} ${item?.team?.slug || ""}`);
  const secondary = definition.key === "cards"
    ? [item?.stats?.yellowCards == null ? null : `${esc(item.stats.yellowCards)} amarelos`, item?.stats?.redCards == null ? null : `${esc(item.stats.redCards)} vermelhos`].filter(Boolean).join(" · ")
    : item?.stats?.appearances == null ? "" : `${esc(item.stats.appearances)} jogos`;
  const crest = item?.team?.crestUrl && /^https:\/\//i.test(item.team.crestUrl)
    ? `<img class="stat-team-crest" src="${esc(item.team.crestUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : "";
  const playerId = item?.player?.id;
  const playerName = /^\d{1,15}$/.test(String(playerId ?? "")) ? `<a class="player-profile-link" href="/jogadores/${esc(playerId)}">${esc(name)}</a>` : esc(name);
  return `<article class="ranking-card${rank <= 3 ? ` podium podium-${rank}` : ""}${vascoHighlight ? " vasco-player" : ""}"><span class="ranking-position">${rank}</span>${photoMarkup(item?.player?.photoUrl, name)}<div class="ranking-player"><strong>${playerName}</strong><span>${crest}${esc(teamName)}</span>${secondary ? `<small>${secondary}</small>` : ""}${vascoHighlight ? '<small class="ranking-vasco-tag">DESTAQUE DO VASCO</small>' : ""}</div><div class="ranking-value"><strong>${esc(statValue(item, definition))}</strong><span>${esc(definition.metric)}</span></div></article>`;
}

export function renderRanking(payload, definition, filteredRows = null) {
  const rows = Array.isArray(filteredRows) ? filteredRows : Array.isArray(payload?.data) ? payload.data : [];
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
  const playerId = player?.id;
  const playerName = /^\d{1,15}$/.test(String(playerId ?? "")) ? `<a class="player-profile-link" href="/jogadores/${esc(playerId)}">${esc(name)}</a>` : esc(name);
  return `<article class="squad-player-card">${photoMarkup(player?.photoUrl, name, "squad-player-photo")}<div class="squad-player-info"><h4>${playerName}</h4><p><span class="squad-shirt">${esc(shirt)}</span><span>${esc(position)}</span></p><small>${esc(age)} · ${esc(nationality)}</small></div></article>`;
}

export function renderSquad(payload, filteredPlayers = null) {
  const players = Array.isArray(filteredPlayers) ? filteredPlayers : Array.isArray(payload?.data) ? payload.data : [];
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

const PROFILE_METRICS = [
  ["appearances", "Jogos"], ["starts", "Titularidades"], ["minutes", "Minutos"], ["goals", "Gols"], ["assists", "Assistências"],
  ["expectedGoals", "xG"], ["expectedAssists", "xA"], ["shots", "Finalizações"], ["shotsOnTarget", "Finalizações no alvo"],
  ["keyPasses", "Passes decisivos"], ["bigChancesCreated", "Grandes chances criadas"], ["passesCompleted", "Passes completos"],
  ["passesAttempted", "Passes tentados"], ["tacklesWon", "Desarmes ganhos"], ["interceptions", "Interceptações"], ["saves", "Defesas"],
  ["yellowCards", "Cartões amarelos"], ["redCards", "Cartões vermelhos"], ["cardPoints", "Pontos disciplinares"], ["avgRating", "Nota média"],
];

function display(value) {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return "Não informado";
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(Number(value));
}

export function renderPlayerProfile(payload) {
  const responseData = payload?.data || payload;
  const player = responseData?.player || responseData || payload?.player || payload;
  if (!player || typeof player !== "object" || !player.name) {
    return '<div class="player-profile-error"><h2>Perfil indisponível</h2><p>Não foi possível encontrar os dados deste jogador na API.</p><a class="news-back-link" href="/#statistics-view">Voltar para Estatísticas</a></div>';
  }
  const team = player.team || responseData?.team || payload?.team || {};
  const stats = player.stats || responseData?.stats || payload?.stats || {};
  const rawPosition = player.detailedPosition || player.position;
  const position = POSITION_LABELS[String(rawPosition || "").toUpperCase()] || (typeof rawPosition === "string" ? rawPosition : "Não informada");
  const number = Number(player.shirtNumber);
  const shirt = Number.isInteger(number) && number > 0 ? String(number) : "Não informado";
  const photo = player.photoUrl || player.imageUrl;
  const metrics = PROFILE_METRICS.filter(([field]) => stats[field] != null && stats[field] !== "");
  return `<article class="player-profile-card"><a class="news-back-link" href="/#statistics-view">← Voltar para Estatísticas</a><header class="player-profile-head">${photoMarkup(photo, player.name, "player-profile-photo")}<div><p class="eyebrow">TEMPORADA ${esc(payload?.meta?.season || "2026")}</p><h2>${esc(player.name)}</h2><p>${esc(team.name || team.shortName || "Clube não informado")} · ${esc(position)}</p></div></header><dl class="player-profile-facts"><div><dt>Camisa</dt><dd>${esc(shirt)}</dd></div><div><dt>Idade</dt><dd>${esc(player.age > 0 ? `${player.age} anos` : "Não informada")}</dd></div><div><dt>Nacionalidade</dt><dd>${esc(player.nationality?.name || player.nationality || "Não informada")}</dd></div><div><dt>Posição</dt><dd>${esc(position)}</dd></div></dl><section class="player-profile-stats"><h3>Estatísticas da temporada</h3>${metrics.length ? `<div class="player-metric-grid">${metrics.map(([field,label]) => `<article><span>${esc(label)}</span><strong>${esc(display(stats[field]))}</strong></article>`).join("")}</div>` : '<p class="stats-empty-inline">A API não forneceu estatísticas para este jogador nesta temporada.</p>'}</section></article>`;
}

export const COMPARISON_METRICS = Object.freeze([
  ["appearances", "Jogos", "all"], ["minutes", "Minutos", "all"], ["goals", "Gols", "field"], ["assists", "Assistências", "field"], ["expectedGoals", "xG", "field"],
  ["expectedAssists", "xA", "field"], ["shots", "Finalizações", "field"], ["shotsOnTarget", "No alvo", "field"], ["keyPasses", "Passes decisivos", "field"],
  ["bigChancesCreated", "Grandes chances criadas", "field"], ["passesCompleted", "Passes completos", "field"], ["tacklesWon", "Desarmes", "field"],
  ["interceptions", "Interceptações", "field"], ["saves", "Defesas", "goalkeeper"], ["yellowCards", "Amarelos", "all"], ["redCards", "Vermelhos", "all"],
]);

function playerRole(position) {
  const value = String(position || "").toLowerCase();
  if (value === "goalkeeper" || value === "gk" || value.includes("goleiro")) return "goalkeeper";
  if (["defender", "midfielder", "forward"].includes(value) || /^(rb|lb|cb|wb|dm|cm|am|rw|lw|st|ss|cf)$/.test(value)) return "field";
  return "unknown";
}

export function collectComparablePlayers(cacheEntries) {
  const players = new Map();
  for (const entry of cacheEntries || []) {
    if (String(entry?.payload?.meta?.season) !== "2026") continue;
    for (const row of entry.payload.data || []) {
      const source = row?.player || (row?.id != null ? row : null);
      if (!source?.id) continue;
      const id = String(source.id);
      const current = players.get(id) || { id, name: source.name || "Jogador", photoUrl: source.photoUrl, team: row.team || {}, stats: {}, season: "2026" };
      current.name = source.name || current.name;
      current.position = source.detailedPosition || source.position || current.position || "";
      current.shirtNumber = source.shirtNumber ?? current.shirtNumber;
      current.age = source.age ?? current.age;
      current.nationality = source.nationality?.name || source.nationality || current.nationality || "";
      if (row?.stats && typeof row.stats === "object") {
        for (const [field, value] of Object.entries(row.stats)) {
          if (value != null && value !== "") current.stats[field] = value;
          else if (!Object.hasOwn(current.stats, field)) current.stats[field] = null;
        }
      }
      if (!current.photoUrl && source.photoUrl) current.photoUrl = source.photoUrl;
      if (!current.team?.name && row.team?.name) current.team = row.team;
      players.set(id, current);
    }
  }
  return [...players.values()].filter(player => Object.values(player.stats).some(value => value != null && value !== "" && Number.isFinite(Number(value)))).sort((a,b) => a.name.localeCompare(b.name, "pt-BR"));
}

export function filterPlayerRows(rows, { name = "", team = "", position = "", squad = false } = {}) {
  const normalizedName = String(name).trim().toLocaleLowerCase("pt-BR");
  return (rows || []).filter(row => {
    const player = squad ? row : row?.player || {};
    const club = squad ? (row?.team?.name || row?.team?.shortName || "") : (row?.team?.name || row?.team?.shortName || "");
    const playerPosition = player?.detailedPosition || player?.position || "";
    return (!normalizedName || String(player?.name || "").toLocaleLowerCase("pt-BR").includes(normalizedName))
      && (!team || club === team)
      && (!position || playerPosition === position);
  });
}

export function renderComparator(players) {
  if (!players?.length) return '<div class="stats-empty">Carregue um ranking para disponibilizar jogadores no comparador. Ele reutiliza apenas dados já carregados.</div>';
  const options = players.map(player => `<option value="${esc(player.id)}">${esc(player.name)} · ${esc(player.team?.shortName || player.team?.name || "Clube não informado")}</option>`).join("");
  return `<div class="compare-controls"><label>Jogador A<select id="compare-player-a">${options}</select></label><label>Jogador B<select id="compare-player-b">${options}</select></label><button id="compare-submit" class="stats-retry" type="button">Comparar</button></div><div id="comparison-output" class="comparison-output"><p class="stats-empty-inline">Selecione dois jogadores diferentes e clique em Comparar.</p></div>`;
}

export function renderComparison(players, firstId, secondId) {
  const a = players.find(player => String(player.id) === String(firstId));
  const b = players.find(player => String(player.id) === String(secondId));
  if (!a || !b || a.id === b.id || a.season !== b.season || a.season !== "2026") return '<p class="stats-empty-inline">Escolha dois jogadores distintos com dados da temporada 2026.</p>';
  const roleA = playerRole(a.position), roleB = playerRole(b.position);
  const compatibleRole = roleA === roleB ? roleA : "unknown";
  const rows = COMPARISON_METRICS.filter(([field, , scope]) => (scope === "all" || scope === compatibleRole) && Number.isFinite(Number(a.stats[field])) && a.stats[field] != null && Number.isFinite(Number(b.stats[field])) && b.stats[field] != null);
  if (!rows.length) return '<p class="stats-empty-inline">Não há estatísticas comparáveis disponíveis para os dois jogadores.</p>';
  return `<div class="compare-head"><div>${photoMarkup(a.photoUrl,a.name,"compare-photo")}<strong>${esc(a.name)}</strong><span>${esc(a.team?.name || "Clube não informado")}</span><span>${esc(positionLabel(a.position))}</span></div><div>${photoMarkup(b.photoUrl,b.name,"compare-photo")}<strong>${esc(b.name)}</strong><span>${esc(b.team?.name || "Clube não informado")}</span><span>${esc(positionLabel(b.position))}</span></div></div><div class="compare-metrics">${rows.map(([field,label]) => { const av=Number(a.stats[field]), bv=Number(b.stats[field]), max=Math.max(Math.abs(av),Math.abs(bv),1); const delta=av-bv; const diff=delta===0 ? "Empate" : `${delta>0?"+":""}${display(delta)} para ${delta>0?esc(a.name):esc(b.name)}`; return `<article class="compare-metric"><header><span>${esc(label)}</span><strong>${esc(display(av))} <i>×</i> ${esc(display(bv))}</strong></header><div class="compare-bars"><span><i style="width:${Math.max(2,Math.abs(av)/max*100)}%"></i></span><span><i style="width:${Math.max(2,Math.abs(bv)/max*100)}%"></i></span></div><small>${diff}</small></article>`; }).join("")}</div>`;
}
