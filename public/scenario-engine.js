const TEAM_OUTCOME_FIELDS = {
  home: ["homeTeam", "home_team"],
  away: ["awayTeam", "away_team"],
};

function first(object, keys) {
  for (const key of keys) if (object?.[key] !== undefined && object[key] !== null) return object[key];
  return undefined;
}

function teamOf(match, side) {
  return first(match, TEAM_OUTCOME_FIELDS[side]) || {};
}

function teamName(team) {
  return String(team?.name || team?.shortName || "Clube");
}

function matchState(match) {
  return String(match?.status || "scheduled").toLowerCase();
}

function isPending(match) {
  return ["scheduled", "live", "halftime", "in_progress"].includes(matchState(match));
}

function kickoff(match) {
  const value = Date.parse(match?.kickoff || "");
  return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
}

function normalizeStanding(row, index) {
  const team = row?.team || {};
  const goalsFor = Number(row?.goalsFor ?? row?.goals_for ?? 0);
  const goalsAgainst = Number(row?.goalsAgainst ?? row?.goals_against ?? 0);
  return {
    id: String(team.id ?? row?.teamId ?? row?.id ?? ""),
    name: teamName(team.name ? team : row),
    position: Number(row?.position ?? row?.rank ?? index + 1),
    points: Number(row?.points ?? row?.pts ?? 0),
    won: Number(row?.won ?? row?.wins ?? 0),
    drawn: Number(row?.drawn ?? row?.draws ?? 0),
    lost: Number(row?.lost ?? row?.losses ?? 0),
    goalsFor,
    goalsAgainst,
    goalDiff: Number(row?.goalDiff ?? row?.goal_difference ?? goalsFor - goalsAgainst),
    row,
  };
}

function positionResult(sorted, index, activeIds) {
  const selected = sorted[index];
  if (!selected) return { label: "—", uncertain: false, teams: [] };
  const points = selected.projectedPoints ?? selected.points;
  const wins = selected.projectedWins ?? selected.won;
  const tied = sorted.filter(team => (team.projectedPoints ?? team.points) === points && (team.projectedWins ?? team.won) === wins);
  if (tied.length > 1 && tied.some(team => activeIds.has(team.id))) {
    return {
      label: `Em aberto: ${tied.map(team => team.name).join(" / ")}`,
      uncertain: true,
      teams: tied.map(team => team.name),
    };
  }
  return { label: selected.name, uncertain: false, teams: [selected.name] };
}

function projectedPosition(sorted, teamId, activeIds) {
  const index = sorted.findIndex(team => team.id === teamId);
  if (index < 0) return { label: "—", uncertain: true };
  const selected = sorted[index];
  const tiedIndexes = sorted.map((team, tiedIndex) => ({ team, tiedIndex }))
    .filter(({ team }) => team.projectedPoints === selected.projectedPoints && team.projectedWins === selected.projectedWins)
    .map(({ tiedIndex }) => tiedIndex);
  if (tiedIndexes.length > 1 && tiedIndexes.some(tiedIndex => activeIds.has(sorted[tiedIndex].id))) {
    const first = tiedIndexes[0] + 1;
    const last = tiedIndexes.at(-1) + 1;
    return { label: `Em aberto (${first}º–${last}º)`, uncertain: true, first, last };
  }
  return { label: `${index + 1}º`, uncertain: false, first: index + 1, last: index + 1 };
}

function resolveMatch(row, fixture) {
  const home = teamOf(fixture, "home");
  const away = teamOf(fixture, "away");
  const homeId = String(home.id ?? "");
  const awayId = String(away.id ?? "");
  if (row.id && homeId === row.id) return "home";
  if (row.id && awayId === row.id) return "away";
  const name = row.name.trim().toLocaleLowerCase("pt-BR");
  if (name && teamName(home).trim().toLocaleLowerCase("pt-BR") === name) return "home";
  if (name && teamName(away).trim().toLocaleLowerCase("pt-BR") === name) return "away";
  return null;
}

export function buildScenarioPage(standingsPayload, matchesPayload, requestedPage = 1, pageSize = 25) {
  const sourceRows = Array.isArray(standingsPayload) ? standingsPayload : standingsPayload?.data;
  const allRows = Array.isArray(sourceRows) ? sourceRows.map(normalizeStanding).sort((a, b) => a.position - b.position) : [];
  const vasco = allRows.find(team => /vasco/i.test(team.name));
  if (!allRows.length || !vasco) return { matches: [], rows: [], total: 0, page: 1, pageCount: 0, error: "A classificação do Vasco não está disponível." };

  const sourceMatches = Array.isArray(matchesPayload) ? matchesPayload : matchesPayload?.data;
  const pending = (Array.isArray(sourceMatches) ? sourceMatches : []).filter(isPending).sort((a, b) => kickoff(a) - kickoff(b));
  if (!pending.length) return { matches: [], rows: [], total: 0, page: 1, pageCount: 0, error: "A API não retornou jogos pendentes para a próxima rodada." };

  const firstRound = pending[0].round;
  const firstKickoff = kickoff(pending[0]);
  const roundMatches = pending.filter(match => {
    if (firstRound !== undefined && firstRound !== null && match.round !== undefined && match.round !== null) return String(match.round) === String(firstRound);
    return Math.abs(kickoff(match) - firstKickoff) <= 72 * 60 * 60_000;
  });

  // Clubes próximos ao 7º lugar e ao Vasco podem alterar as posições exibidas.
  const eighthPlace = allRows.find(team => team.position === 8);
  const reachablePointsFloor = Number(eighthPlace?.points ?? 0) - 6;
  const focused = allRows.filter(team => team.position <= 12 || team.points >= reachablePointsFloor || Math.abs(team.position - vasco.position) <= 3);
  const relevant = roundMatches.filter(match => focused.some(team => resolveMatch(team, match) !== null));
  if (!relevant.length) return { matches: [], rows: [], total: 0, page: 1, pageCount: 0, round: firstRound ?? null, error: "Não há jogos pendentes relevantes na próxima rodada retornada pela API." };

  const tracked = new Set();
  for (const match of relevant) {
    const home = teamOf(match, "home");
    const away = teamOf(match, "away");
    if (home.id != null) tracked.add(String(home.id));
    if (away.id != null) tracked.add(String(away.id));
  }
  const total = 3 ** relevant.length;
  const pageCount = Math.ceil(total / pageSize);
  const page = Math.min(Math.max(1, Number(requestedPage) || 1), Math.max(1, pageCount));
  const start = (page - 1) * pageSize;
  const end = Math.min(total, start + pageSize);
  const pageRows = [];

  for (let scenarioIndex = start; scenarioIndex < end; scenarioIndex += 1) {
    let code = scenarioIndex;
    const outcomes = relevant.map(() => {
      const outcome = code % 3;
      code = Math.floor(code / 3);
      return outcome;
    });
    const projection = allRows.map(team => ({ ...team, projectedPoints: team.points, projectedWins: team.won }));

    relevant.forEach((fixture, index) => {
      const home = teamOf(fixture, "home");
      const away = teamOf(fixture, "away");
      const homeRow = projection.find(team => team.id === String(home.id ?? "")) || projection.find(team => team.name.toLowerCase() === teamName(home).toLowerCase());
      const awayRow = projection.find(team => team.id === String(away.id ?? "")) || projection.find(team => team.name.toLowerCase() === teamName(away).toLowerCase());
      if (!homeRow || !awayRow) return;
      if (outcomes[index] === 0) {
        homeRow.projectedPoints += 3;
        homeRow.projectedWins += 1;
      } else if (outcomes[index] === 1) {
        homeRow.projectedPoints += 1;
        awayRow.projectedPoints += 1;
      } else {
        awayRow.projectedPoints += 3;
        awayRow.projectedWins += 1;
      }
    });

    projection.sort((a, b) => b.projectedPoints - a.projectedPoints || b.projectedWins - a.projectedWins || b.goalDiff - a.goalDiff || b.goalsFor - a.goalsFor || a.position - b.position);
    const currentRoundPending = new Set(projection.filter(team => tracked.has(team.id)).map(team => team.id));
    const seventh = positionResult(projection, 6, currentRoundPending);
    const eighth = positionResult(projection, 7, currentRoundPending);
    pageRows.push({ outcomes, seventh, eighth, vascoPosition: projectedPosition(projection, vasco.id, currentRoundPending) });
  }

  return { matches: relevant, rows: pageRows, total, page, pageCount, round: firstRound ?? null, pageSize };
}
