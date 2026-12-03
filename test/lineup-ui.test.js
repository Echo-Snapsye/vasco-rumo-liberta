import test from "node:test";
import assert from "node:assert/strict";
import { renderLineupDetails } from "../public/lineup-ui.js";

const players = (names, positions, offset = 1) => names.map((name, index) => ({
  player: { id: index + offset, name },
  shirtNumber: index + offset,
  position: positions[index],
}));

test("renderiza titulares em campo pela formação e separa reservas", () => {
  const starting = players(
    ["Goleiro", "Lateral A", "Zagueiro A", "Zagueiro B", "Lateral B", "Volante A", "Volante B", "Ponta A", "Meia", "Ponta B", "Atacante"],
    ["GK", "LB", "CB", "CB", "RB", "CM", "CM", "LW", "AM", "RW", "ST"],
  );
  const payload = { data: {
    homeTeam: { name: "Vasco" }, awayTeam: { name: "Santos" },
    lineups: {
      home: { formation: "4-2-3-1", starting, bench: players(["Reserva"], ["CB"], 20) },
      away: { formation: "4-3-3", starting: players(Array.from({ length: 11 }, (_, i) => `Visitante ${i + 1}`), ["GK", "LB", "CB", "CB", "RB", "CM", "CM", "CM", "LW", "ST", "RW"], 30), bench: [] },
    },
  } };
  const html = renderLineupDetails(payload);
  assert.match(html, /Mandante/);
  assert.match(html, /Visitante/);
  assert.match(html, /4-2-3-1/);
  assert.match(html, /4-3-3/);
  assert.match(html, /Goleiro/);
  assert.match(html, /Reserva/);
  assert.match(html, /lineup-field/);
  assert.match(html, /lineup-bench-list/);
  assert.match(html, /não informa se foram confirmados oficialmente/);
});

test("não inventa titulares quando escalação está ausente ou incompleta", () => {
  const html = renderLineupDetails({ data: { homeTeam: { name: "Vasco" }, awayTeam: { name: "Santos" }, lineups: { home: { starting: [] }, away: null } } });
  assert.match(html, /ainda não foi disponibilizada pela API/);
  assert.doesNotMatch(html, /lineup-player/);
});

test("escapa nomes da API antes de inserir em HTML", () => {
  const starting = players(["<script>alert(1)</script>", ...Array.from({ length: 10 }, (_, i) => `Jogador ${i}`)], ["GK", "LB", "CB", "CB", "RB", "CM", "CM", "LW", "AM", "RW", "ST"]);
  const html = renderLineupDetails({ data: { lineups: { home: { formation: "4-2-3-1", starting }, away: {} } } });
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});
