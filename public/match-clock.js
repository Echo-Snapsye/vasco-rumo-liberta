const MINUTE_RE = /^(\d{1,3})(?:\+(\d{1,2}))?$/;

export function normalizeMatchStatus(value) {
  const status = String(value || "scheduled").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (status === "in_progress" || status === "inprogress") return "live";
  return status;
}

export function matchClockId(match) {
  if (match?.id != null) return String(match.id);
  return [match?.homeTeam?.id || match?.homeTeam?.name || "home", match?.awayTeam?.id || match?.awayTeam?.name || "away", match?.kickoff || "unknown"].join("-");
}

export function parseOfficialMinute(value) {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    const minute = Math.floor(value);
    return { seconds: minute * 60, addedFrom: null };
  }
  const match = String(value ?? "").trim().match(MINUTE_RE);
  if (!match) return null;
  const minute = Number(match[1]);
  const added = match[2] == null ? null : Number(match[2]);
  return { seconds: (minute + (added || 0)) * 60, addedFrom: added == null ? null : minute };
}

export function matchClockSeconds(clock, monotonicNow) {
  if (!clock || !Number.isFinite(clock.baseSeconds)) return null;
  if (clock.status !== "live") return clock.baseSeconds;
  const elapsed = Math.max(0, Math.floor((monotonicNow - clock.syncedAt) / 1000));
  return clock.baseSeconds + elapsed;
}

export function syncMatchClock(match, previous, monotonicNow, wallNow = Date.now()) {
  const id = matchClockId(match);
  const status = normalizeMatchStatus(match?.status);
  const official = parseOfficialMinute(match?.minute);
  const sameMatch = previous?.matchId === id;
  const previousSeconds = sameMatch ? matchClockSeconds(previous, monotonicNow) : null;
  let baseSeconds = null;
  let addedFrom = null;

  if (status === "live") {
    if (official) {
      const sourceAt = typeof match?.clockUpdatedAt === "number" ? match.clockUpdatedAt : Date.parse(match?.clockUpdatedAt || "");
      const sourceAge = Number.isFinite(sourceAt) ? Math.max(0, Math.floor((wallNow - sourceAt) / 1000)) : 0;
      const officialAtResponse = official.seconds + sourceAge;
      const retainPrediction = previousSeconds != null && officialAtResponse < previousSeconds;
      baseSeconds = retainPrediction ? previousSeconds : officialAtResponse;
      addedFrom = retainPrediction ? previous.addedFrom : official.addedFrom;
    } else if (previousSeconds != null) {
      baseSeconds = previousSeconds;
      addedFrom = previous.addedFrom;
    }
  } else if (status === "halftime" || status === "finished") {
    const receivedSeconds = official?.seconds ?? previousSeconds;
    baseSeconds = receivedSeconds == null ? null : Math.max(receivedSeconds, previousSeconds ?? 0);
    addedFrom = official?.addedFrom ?? previous?.addedFrom ?? null;
  }

  return { matchId: id, status, baseSeconds, addedFrom, syncedAt: monotonicNow, receivedAt: wallNow };
}

export function formatMatchClock(clock, monotonicNow) {
  const totalSeconds = matchClockSeconds(clock, monotonicNow);
  if (totalSeconds == null) return "—:—";
  const elapsed = Math.max(0, Math.floor(totalSeconds));
  const minute = Math.floor(elapsed / 60);
  const seconds = String(elapsed % 60).padStart(2, "0");
  const minuteText = clock.addedFrom != null && minute >= clock.addedFrom
    ? `${clock.addedFrom}+${minute - clock.addedFrom}`
    : String(minute).padStart(2, "0");
  return `${minuteText}:${seconds}`;
}
