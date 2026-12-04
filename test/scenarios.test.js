import test from "node:test";
import assert from "node:assert/strict";
import { buildScenarioPage } from "../public/scenario-engine.js";

const standings = { data: [
  { position: 1, points: 65, won: 20, goalsFor: 55, goalsAgainst: 20, team: { id: 1, name: "Flamengo" } },
  { position: 2, points: 60, won: 18, goalsFor: 50, goalsAgainst: 25, team: { id: 2, name: "Palmeiras" } },
  { position: 3, points: 57, won: 17, goalsFor: 48, goalsAgainst: 27, team: { id: 3, name: "Cruzeiro" } },
  { position: 4, points: 55, won: 16, goalsFor: 45, goalsAgainst: 25, team: { id: 4, name: "Fluminense" } },
  { position: 5, points: 53, won: 15, goalsFor: 41, goalsAgainst: 26, team: { id: 5, name: "Bahia" } },
  { position: 6, points: 50, won: 14, goalsFor: 40, goalsAgainst: 30, team: { id: 6, name: "Athletico" } },
  { position: 7, points: 45, won: 13, goalsFor: 39, goalsAgainst: 35, team: { id: 7, name: "Santos" } },
  { position: 8, points: 44, won: 12, goalsFor: 38, goalsAgainst: 36, team: { id: 8, name: "Vasco da Gama" } },
  { position: 9, points: 42, won: 11, goalsFor: 36, goalsAgainst: 35, team: { id: 9, name: "Corinthians" } },
  { position: 10, points: 40, won: 10, goalsFor: 35, goalsAgainst: 36, team: { id: 10, name: "Botafogo" } },
  { position: 11, points: 38, won: 9, goalsFor: 32, goalsAgainst: 35, team: { id: 11, name: "Vitória" } },
  { position: 12, points: 37, won: 9, goalsFor: 31, goalsAgainst: 36, team: { id: 12, name: "Grêmio" } },
] };

const fixtures = { data: [
  { id: 100, round: 38, status: "scheduled", kickoff: "2026-12-03T20:00:00.000Z", homeTeam: { id: 8, name: "Vasco da Gama" }, awayTeam: { id: 7, name: "Santos" }, score: { home: null, away: null } },
] };

test("gera os três resultados possíveis e projeta 7º/8º", () => {
  const result = buildScenarioPage(standings, fixtures, 1, 25);
  assert.equal(result.total, 3);
  assert.equal(result.matches.length, 1);
  assert.deepEqual(result.rows.map(row => row.outcomes[0]), [0, 1, 2]);
  assert.equal(result.rows[0].seventh.label, "Vasco da Gama");
  assert.equal(result.rows[1].seventh.label, "Santos");
  assert.equal(result.rows[2].seventh.label, "Santos");
  assert.ok(result.rows.every(row => row.vascoPosition.label));
  assert.match(result.rows[0].vascoPosition.label, /º|Em aberto/);
  assert.equal(result.rows.length, 3);
});

test("pagina os cenários sem recalcular a temporada", () => {
  const page = buildScenarioPage(standings, fixtures, 2, 1);
  assert.equal(page.total, 3);
  assert.equal(page.pageCount, 3);
  assert.equal(page.rows.length, 1);
  assert.deepEqual(page.rows[0].outcomes, [1]);
});

test("não cria possibilidades para jogos encerrados", () => {
  const finished = { data: fixtures.data.map(match => ({ ...match, status: "finished", score: { home: 2, away: 0 } })) };
  const result = buildScenarioPage(standings, finished);
  assert.equal(result.total, 0);
  assert.match(result.error, /jogos pendentes/);
});

test("marca empate por pontos e vitórias sem inventar saldo futuro", () => {
  const tied = { data: standings.data.map(row => row.position === 7 || row.position === 8 ? { ...row, points: 45, won: 12 } : row) };
  const result = buildScenarioPage(tied, fixtures, 1, 25);
  const draw = result.rows.find(row => row.outcomes[0] === 1);
  assert.equal(draw.seventh.uncertain, true);
  assert.match(draw.seventh.label, /Em aberto/);
});
