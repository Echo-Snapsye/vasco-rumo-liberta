import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { formatResultDate, formatResultTime, groupResults } from "../public/results-ui.js";

const game = (id, date, round, extra = {}) => ({
  id, season: 2026, status: "finished", kickoff: date,
  round, score: { home: 1, away: 0 }, ...extra,
});

test("resultados agrupam por data BRT e ordenam partidas mais recentes primeiro", () => {
  const groups = groupResults([
    game(1, "2026-08-01T15:00:00Z", 20),
    game(2, "2026-08-02T18:00:00Z", 21),
    game(3, "2026-08-01T20:00:00Z", 20),
  ], { season: 2026 });
  assert.deepEqual(groups.map(group => group.date), ["2026-08-02", "2026-08-01"]);
  assert.deepEqual(groups[1].matches.map(item => item.id), [3, 1]);
  assert.equal(formatResultDate("2026-08-01"), "sábado, 1 de agosto de 2026");
  assert.equal(formatResultTime("2026-08-02T18:00:00Z"), "15:00");
});

test("modo rodada ordena rodadas descendentemente e deixa rodada ausente por último", () => {
  const groups = groupResults([
    game("old", "2026-08-01T20:00:00Z", 2),
    game("new", "2026-08-02T18:00:00Z", 10),
    game("unknown", "bad-date", null),
  ], { mode: "round", season: 2026 });
  assert.deepEqual(groups.map(group => group.round), [10, 2, null]);
  assert.deepEqual(groups.at(-1).matches.map(item => item.id), ["unknown"]);
});

test("descarta outras temporadas, partidas não encerradas e IDs duplicados", () => {
  const groups = groupResults([
    game(1, "2026-08-01T20:00:00Z", 2),
    game(1, "2026-08-01T20:00:00Z", 2),
    game(2, "2025-08-01T20:00:00Z", 2, { season: 2025 }),
    game(3, "2026-08-01T20:00:00Z", 2, { status: "scheduled" }),
    game(4, "sem data", null),
  ], { mode: "date", season: 2026 });
  assert.equal(groups.reduce((sum, group) => sum + group.matches.length, 0), 2);
  assert.equal(groups.at(-1).date, null);
  assert.equal(groups.at(-1).matches[0].id, 4);
});

test("HTML oferece os controles de agrupamento e descreve o arquivo da temporada", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /data-results-mode="date"/);
  assert.match(html, /data-results-mode="round"/);
  assert.match(html, /Todos os jogos finalizados que a API disponibiliza para a temporada atual/);
  assert.match(html, /script\.js\?v=history-results-2/);
});
