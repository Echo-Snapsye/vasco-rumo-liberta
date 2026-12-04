import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { summarizeVascoStandings, getCompetitionProjection, findVascoNextMatch, selectVascoRecentResults, renderHomeNextMatch, renderHomeRecentResults } from "../public/home-ui.js";

const fixture = (id, kickoff, home, away, extra = {}) => ({
  id, season: "2026", kickoff, status: "scheduled",
  homeTeam: { id: 1, name: home }, awayTeam: { id: 2, name: away }, ...extra,
});

test("resumo inicial usa campanha e zona continental informadas pela tabela", () => {
  const summary = summarizeVascoStandings({ data: [
    { position: 6, points: 36, zone: "copa-libertadores-qualifiers", team: { name: "Santos" } },
    { position: 8, points: 31, zone: "copa-sudamericana", team: { name: "Vasco da Gama" }, won: 9, drawn: 4, lost: 7 },
    { position: 10, points: 29, zone: null, team: { name: "Outro" } },
  ] });
  assert.equal(summary.position, 8);
  assert.equal(summary.points, 31);
  assert.deepEqual([summary.won, summary.drawn, summary.lost], [9, 4, 7]);
  assert.equal(summary.cutPosition, 6);
  assert.equal(summary.gap, 5);
  assert.equal(summary.insideZone, false);
});

test("projeção da competição acompanha as cinco faixas de posição configuradas", () => {
  const cases = [
    [1, "Copa Libertadores", "1º–5º"], [5, "Copa Libertadores", "1º–5º"],
    [6, "Pré-Libertadores", "6º–7º"], [7, "Pré-Libertadores", "6º–7º"],
    [8, "Copa Sul-Americana", "8º–13º"], [13, "Copa Sul-Americana", "8º–13º"],
    [14, "Fora da zona continental", "14º–16º"], [16, "Fora da zona continental", "14º–16º"],
    [17, "Zona de rebaixamento", "17º–20º"], [20, "Zona de rebaixamento", "17º–20º"],
  ];
  for (const [position, competition, range] of cases) {
    assert.deepEqual(getCompetitionProjection(position), { competition, range });
  }
  assert.equal(getCompetitionProjection(0), null);
  assert.equal(getCompetitionProjection(21), null);
  assert.equal(getCompetitionProjection(null), null);
});

test("resumo encontra o Vasco em 9º e projeta a Copa Sul-Americana", () => {
  const summary = summarizeVascoStandings({ data: [
    { position: 9, points: 53, zone: "copa-sudamericana", team: { id: 1, name: "Vasco da Gama" } },
  ] });
  assert.equal(summary.position, 9);
  assert.equal(summary.competition, "Copa Sul-Americana");
  assert.equal(summary.positionRange, "8º–13º");
});

test("página invalida cache dos módulos e atualiza o card após carregar a classificação", async () => {
  const [html, script] = await Promise.all([
    readFile(new URL("../public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../public/script.js", import.meta.url), "utf8"),
  ]);
  assert.match(html, /script\.js\?v=projection-card-4/);
  assert.match(script, /from \"\/home-ui\.js\?v=projection-card-4\"/);
  assert.match(script, /const rows = dataRows\(state\.standings\)/);
  assert.match(script, /summarizeVascoStandings\(\{ data: rows \}\)/);
  const loadStart = script.indexOf("async function loadInitial()");
  const renderAt = script.indexOf("  renderAll();", loadStart);
  const allSettledAt = script.indexOf("await Promise.allSettled([", loadStart);
  assert.ok(loadStart >= 0 && allSettledAt > loadStart && renderAt > allSettledAt);
});

test("resumo não inventa corte continental quando zona não vem da API", () => {
  const summary = summarizeVascoStandings({ data: [{ position: 8, points: 31, team: { slug: "vasco-da-gama" } }] });
  assert.equal(summary.position, 8);
  assert.equal(summary.gap, null);
  assert.equal(summary.cutPosition, null);
  assert.equal(summarizeVascoStandings({ data: [] }), null);
});

test("próximo compromisso escolhe jogo futuro do Vasco e descarta partidas encerradas ou adiadas", () => {
  const now = Date.parse("2026-07-01T12:00:00Z");
  const expected = fixture(4, "2026-07-03T18:00:00Z", "Vasco", "Botafogo", { round: 15 });
  const result = findVascoNextMatch({ data: [
    fixture(1, "2026-06-30T18:00:00Z", "Vasco", "Fluminense"),
    fixture(2, "2026-07-02T18:00:00Z", "Vasco", "Grêmio", { status: "postponed" }),
    fixture(3, "2026-07-02T10:00:00Z", "Flamengo", "Bahia"),
    expected,
  ] }, now);
  assert.equal(result.id, 4);
  assert.equal(findVascoNextMatch({ data: [fixture(5, null, "Vasco", "Santos")] }, now).id, 5, "fixture informado sem data continua visível, com data a confirmar");
});

test("partida sem data só é mostrada como próxima se vier explicitamente agendada", () => {
  const now = Date.parse("2026-07-01T12:00:00Z");
  const scheduled = fixture(6, null, "Vasco", "Santos", { status: "scheduled" });
  assert.equal(findVascoNextMatch({ data: [scheduled] }, now).id, 6);
  assert.equal(findVascoNextMatch({ data: [fixture(7, null, "Vasco", "Botafogo", { status: "unknown" })] }, now), null);
  assert.equal(findVascoNextMatch({ data: [fixture(8, null, "Vasco", "Grêmio", { status: null })] }, now), null);
});

test("próximo jogo ao vivo tem prioridade sobre jogos agendados", () => {
  const live = fixture(1, null, "Vasco", "Santos", { status: "live" });
  const upcoming = fixture(2, "2026-07-03T18:00:00Z", "Vasco", "Botafogo");
  assert.equal(findVascoNextMatch({ data: [upcoming, live] }, Date.parse("2026-07-01T12:00:00Z")).id, 1);
});

test("últimos resultados ficam na temporada indicada, em ordem recente, sem completar placares ausentes", () => {
  const rows = [
    fixture(1, "2026-06-01T12:00:00Z", "Vasco", "Santos", { status: "finished", score: { home: 2, away: 0 } }),
    fixture(2, "2026-06-03T12:00:00Z", "Botafogo", "Vasco", { status: "finished", score: { home: 1, away: 1 } }),
    fixture(3, "2026-06-05T12:00:00Z", "Flamengo", "Bahia", { status: "finished", score: { home: 4, away: 0 } }),
    fixture(4, "2025-06-06T12:00:00Z", "Vasco", "Grêmio", { season: "2025", status: "finished", score: { home: 3, away: 0 } }),
    fixture(5, "2026-06-07T12:00:00Z", "Vasco", "Palmeiras", { status: "finished", score: { home: null, away: null } }),
  ];
  const selected = selectVascoRecentResults({ data: rows }, "2026");
  assert.deepEqual(selected.map(match => match.id), [5, 2, 1]);
  const html = renderHomeRecentResults({ data: rows }, "2026");
  assert.match(html, /Placar indisponível/);
  assert.match(html, /Empate/);
  assert.match(html, /Vitória/);
  assert.doesNotMatch(html, /Derrota/);
});

test("cartão de próximo compromisso apresenta apenas informações retornadas e escapa texto", () => {
  const match = fixture(9, null, "Vasco <SC>", "Santos", { venue: null });
  const html = renderHomeNextMatch(match);
  assert.match(html, /Data e horário não informados/);
  assert.match(html, /Vasco &lt;SC&gt;/);
  assert.doesNotMatch(html, /<SC>/);
  assert.doesNotMatch(html, /Estádio inventado/);
  assert.match(renderHomeNextMatch(null), /não retornou um próximo compromisso/);
});
