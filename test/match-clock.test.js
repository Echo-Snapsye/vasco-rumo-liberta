import test from "node:test";
import assert from "node:assert/strict";
import { formatMatchClock, matchClockSeconds, parseOfficialMinute, syncMatchClock } from "../public/match-clock.js";

const live = (minute, status = "live") => ({ id: 42, status, minute, kickoff: "2026-12-02T20:00:00-03:00" });

test("retoma no minuto oficial e avança segundos localmente", () => {
  const clock = syncMatchClock(live(22), null, 1_000);
  assert.equal(formatMatchClock(clock, 1_000), "22:00");
  assert.equal(formatMatchClock(clock, 28_000), "22:27");
  assert.equal(matchClockSeconds(clock, 28_000), 1_347);
});

test("após recarregar, retoma o minuto usando a idade do cache do servidor", () => {
  const cachedAt = 1_800_000_000_000;
  const match = { ...live(22), clockUpdatedAt: cachedAt };
  const clock = syncMatchClock(match, null, 10_000, cachedAt + 60_000);
  assert.equal(formatMatchClock(clock, 10_000), "23:00");
  assert.equal(formatMatchClock(clock, 37_000), "23:27");
});

test("sincronizações repetidas não zeram segundos nem acumulam intervalos", () => {
  const first = syncMatchClock(live(22), null, 1_000);
  const atSync = syncMatchClock(live(22), first, 28_000);
  assert.equal(formatMatchClock(atSync, 28_000), "22:27");
  assert.equal(formatMatchClock(atSync, 41_000), "22:40");
  const corrected = syncMatchClock(live(23), atSync, 41_000);
  assert.equal(formatMatchClock(corrected, 41_000), "23:00");
  assert.equal(formatMatchClock(corrected, 44_000), "23:03");
});

test("corrige para frente quando o minuto oficial está adiante", () => {
  const first = syncMatchClock(live(22), null, 0);
  const corrected = syncMatchClock(live(24), first, 30_000);
  assert.equal(formatMatchClock(corrected, 30_000), "24:00");
});

test("intervalo pausa o relógio e encerramento o congela", () => {
  const first = syncMatchClock(live(45), null, 0);
  const halftime = syncMatchClock(live(45, "halftime"), first, 27_000);
  assert.equal(halftime.status, "halftime");
  assert.equal(formatMatchClock(halftime, 80_000), "45:27");
  const finished = syncMatchClock(live(90, "finished"), halftime, 81_000);
  assert.equal(finished.status, "finished");
  assert.equal(formatMatchClock(finished, 200_000), "90:00");
});

test("interpreta acréscimos quando vêm no minuto oficial", () => {
  assert.deepEqual(parseOfficialMinute("45+2"), { seconds: 2_820, addedFrom: 45 });
  const clock = syncMatchClock(live("45+2"), null, 0);
  assert.equal(formatMatchClock(clock, 27_000), "45+2:27");
});

test("não inventa relógio se a partida ao vivo vier sem minuto", () => {
  const clock = syncMatchClock(live(null), null, 0);
  assert.equal(formatMatchClock(clock, 27_000), "—:—");
  assert.equal(formatMatchClock(syncMatchClock({ id: 43, status: "live" }, null, 0), 0), "—:—");
});

test("não inicia contador para partidas agendadas, adiadas ou canceladas", () => {
  for (const status of ["scheduled", "postponed", "cancelled"]) {
    const clock = syncMatchClock({ id: 44, status, minute: null }, null, 0);
    assert.equal(clock.baseSeconds, null);
  }
});
