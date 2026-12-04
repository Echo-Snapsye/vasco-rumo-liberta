const TIMEZONE = "America/Sao_Paulo";

function dateKey(value) {
  const timestamp = Date.parse(value || "");
  if (!Number.isFinite(timestamp)) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(timestamp);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function kickoffTime(value) {
  const timestamp = Date.parse(value || "");
  if (!Number.isFinite(timestamp)) return NaN;
  return timestamp;
}

export function groupResults(matches, { mode = "date", season = null } = {}) {
  const groups = new Map();
  const seen = new Set();
  const rows = (Array.isArray(matches) ? matches : []).filter(match => {
    if (match?.status !== "finished" || match?.id == null) return false;
    if (season != null && String(match?.season) !== String(season)) return false;
    const id = String(match.id);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  for (const match of rows) {
    const parsedRound = Number(match?.round);
    const round = Number.isInteger(parsedRound) && parsedRound > 0 ? parsedRound : null;
    const day = dateKey(match?.kickoff);
    const key = mode === "round"
      ? (round == null ? "round-unknown" : `round-${round}`)
      : (day == null ? "date-unknown" : `date-${day}`);
    if (!groups.has(key)) groups.set(key, {
      key,
      mode,
      date: day,
      round,
      matches: [],
    });
    groups.get(key).matches.push(match);
  }

  for (const group of groups.values()) {
    group.matches.sort((a,b) => {
      const first = kickoffTime(a?.kickoff), second = kickoffTime(b?.kickoff);
      if (!Number.isFinite(first)) return Number.isFinite(second) ? 1 : 0;
      if (!Number.isFinite(second)) return -1;
      return second - first;
    });
  }

  return [...groups.values()].sort((a,b) => {
    if (mode === "round") {
      if (a.round == null) return b.round == null ? 0 : 1;
      if (b.round == null) return -1;
      return b.round - a.round;
    }
    if (a.date == null) return b.date == null ? 0 : 1;
    if (b.date == null) return -1;
    return b.date.localeCompare(a.date);
  });
}

export function formatResultDate(date) {
  if (!date) return "Data não informada";
  const timestamp = Date.parse(`${date}T12:00:00Z`);
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: TIMEZONE }).format(timestamp)
    : "Data não informada";
}

export function formatResultTime(kickoff) {
  const timestamp = Date.parse(kickoff || "");
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TIMEZONE }).format(timestamp)
    : "Horário não informado";
}

export function resultOutcome(match) {
  const rawHome = match?.score?.home;
  const rawAway = match?.score?.away;
  if (rawHome == null || rawAway == null || rawHome === "" || rawAway === "") return { key: "unknown", label: "Resultado indisponível" };
  const home = Number(rawHome);
  const away = Number(rawAway);
  if (!Number.isFinite(home) || !Number.isFinite(away)) return { key: "unknown", label: "Resultado indisponível" };
  const homeTeam = match?.homeTeam || match?.home_team || {};
  const awayTeam = match?.awayTeam || match?.away_team || {};
  const vascoHome = /vasco/i.test(String(homeTeam.name || homeTeam.shortName || ""));
  const vascoAway = /vasco/i.test(String(awayTeam.name || awayTeam.shortName || ""));
  if (home === away) return { key: "draw", label: "Empate" };
  const vascoWon = vascoHome ? home > away : vascoAway ? away > home : null;
  if (vascoWon === true) return { key: "victory", label: "Vitória do Vasco" };
  if (vascoWon === false) return { key: "defeat", label: "Derrota do Vasco" };
  return { key: home > away ? "home-win" : "away-win", label: `${homeTeam.name || "Mandante"} venceu` };
}
