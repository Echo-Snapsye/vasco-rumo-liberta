import test from "node:test";
import assert from "node:assert/strict";
import { PLAYER_RANKINGS, renderRanking, renderSquad, renderPlayerProfile, collectComparablePlayers, renderComparator, renderComparison, filterPlayerRows, positionLabel } from "../public/statistics-ui.js";

const rankingDefinition = PLAYER_RANKINGS.find(item => item.key === "scorers");

test("ranking usa posição, foto, jogador, clube e valor da resposta da API", () => {
  const payload = { data: [{ rank: 1, player: { name: "Atacante", photoUrl: "https://cdn.example/player.png" }, team: { name: "Vasco", crestUrl: "https://cdn.example/club.png" }, value: 12, stats: { appearances: 18 } }] };
  const html = renderRanking(payload, rankingDefinition);
  assert.match(html, /podium-1/);
  assert.match(html, /alt="Foto de Atacante"/);
  assert.match(html, /Atacante/);
  assert.match(html, /Vasco/);
  assert.match(html, />12</);
  assert.match(html, /18 jogos/);
  assert.match(html, /vasco-player/);
  assert.match(html, /DESTAQUE DO VASCO/);
});

test("foto ausente usa placeholder neutro e valores ausentes não viram estatística inventada", () => {
  const html = renderRanking({ data: [{ rank: 1, player: { name: "Sem foto" }, team: {}, value: null, stats: {} }] }, rankingDefinition);
  assert.match(html, /photo-placeholder/);
  assert.match(html, /—/);
  assert.match(html, /Clube não informado/);
});

test("ranking de cartões mostra a definição da API sem inventar cartões ausentes", () => {
  const definition = PLAYER_RANKINGS.find(item => item.key === "cards");
  const html = renderRanking({ data: [{ rank: 1, player: { name: "Atleta" }, team: { name: "Clube" }, value: 5, stats: { yellowCards: 2, redCards: null } }] }, definition);
  assert.match(html, /Pontos disciplinares/);
  assert.match(html, /2 amarelos/);
  assert.doesNotMatch(html, /0 vermelhos/);
});

test("elenco é agrupado pelas quatro posições e preserva campos ausentes sem inventar dados", () => {
  const html = renderSquad({ data: [
    { name: "Goleiro", photoUrl: "https://cdn.example/gk.png", position: "goalkeeper", detailedPosition: "GK", age: 30, nationality: { name: "Brazil" }, shirtNumber: 1 },
    { name: "Zagueiro", position: "defender", detailedPosition: "CB", age: null, nationality: null, shirtNumber: -1 },
    { name: "Meia", position: "midfielder", detailedPosition: "CM", shirtNumber: 8 },
    { name: "Atacante", position: "forward", detailedPosition: "ST", shirtNumber: 9 },
    { name: "Sem posição", position: null, detailedPosition: null, shirtNumber: null },
  ] });
  assert.match(html, /Goleiros/);
  assert.match(html, /Defensores/);
  assert.match(html, /Meio-campistas/);
  assert.match(html, /Atacantes/);
  assert.match(html, /Posição não informada/);
  assert.match(html, /Idade não informada/);
  assert.match(html, /Nacionalidade não informada/);
  assert.match(html, /Lateral|Zagueiro/);
  assert.doesNotMatch(html, />-1</);
});

test("resposta sem elenco ou ranking mostra estado vazio", () => {
  assert.match(renderSquad({ data: [] }), /A API não retornou/);
  assert.match(renderRanking({ data: [] }, rankingDefinition), /A API não retornou/);
});

test("rankings e elenco abrem URL própria de perfil apenas com ID disponível", () => {
  const ranking = renderRanking({ data: [{ rank: 1, player: { id: 9021, name: "Atacante" }, team: { name: "Vasco" }, value: 3 }] }, rankingDefinition);
  const squad = renderSquad({ data: [{ id: 9022, name: "Goleiro", position: "goalkeeper", detailedPosition: "GK" }] });
  assert.match(ranking, /href="\/jogadores\/9021"/);
  assert.match(squad, /href="\/jogadores\/9022"/);
  assert.doesNotMatch(renderRanking({ data: [{ player: { name: "Sem ID" }, team: {}, value: 1 }] }, rankingDefinition), /href="\/jogadores/);
});

test("perfil mostra somente campos e métricas fornecidos pela API", () => {
  const html = renderPlayerProfile({ meta: { season: "2026" }, data: { id: 17, name: "Atacante", team: { name: "Vasco" }, position: "forward", detailedPosition: "ST", shirtNumber: 9, age: 24, nationality: { name: "Brasil" }, stats: { goals: 8, expectedGoals: 6.3, assists: null } } });
  assert.match(html, /Atacante/);
  assert.match(html, /Vasco/);
  assert.match(html, /Centroavante/);
  assert.match(html, /Brasil/);
  assert.match(html, /xG/);
  assert.doesNotMatch(html, /Assistências/);
  assert.match(renderPlayerProfile({ data: null }), /Perfil indisponível/);
});

test("filtros combinam nome, clube e posição sem modificar nem completar os dados", () => {
  const rows = [
    { player: { name: "Álvaro", position: "ST" }, team: { name: "Vasco" } },
    { player: { name: "Bruno", position: "GK" }, team: { name: "Vasco" } },
    { player: { name: "Carlos", position: "ST" }, team: { name: "Flamengo" } },
  ];
  assert.deepEqual(filterPlayerRows(rows, { name: "álv", team: "Vasco", position: "ST" }), [rows[0]]);
  assert.deepEqual(filterPlayerRows(rows, { team: "Vasco" }), [rows[0], rows[1]]);
});

test("comparador usa somente dados carregados da temporada 2026 e compara campos comuns", () => {
  const entries = [{ payload: { meta: { season: "2026" }, data: [
    { player: { id: 1, name: "Um", detailedPosition: "ST" }, team: { name: "A" }, stats: { goals: 8, assists: 2, expectedGoals: null } },
    { player: { id: 2, name: "Dois", detailedPosition: "RW" }, team: { name: "B" }, stats: { goals: 5, assists: 2 } },
  ] } }, { payload: { meta: { season: "2026" }, data: [{ id: 1, name: "Um", detailedPosition: "ST", age: 22, shirtNumber: 9, nationality: { name: "Brasil" }, team: { name: "A" } }] } }, { payload: { meta: { season: "2025" }, data: [{ player: { id: 3, name: "Antigo" }, stats: { goals: 99 } }] } }];
  const players = collectComparablePlayers(entries);
  assert.equal(players.length, 2);
  assert.match(renderComparator(players), /compare-player-a/);
  const html = renderComparison(players, 1, 2);
  assert.match(html, /3 para Um/);
  assert.match(html, /Centroavante/);
  assert.match(html, /Assistências/);
  assert.doesNotMatch(html, /xG/);
  assert.match(renderComparison(players, 1, 1), /Escolha dois jogadores/);
});

test("comparador omite defesas quando compara atleta de linha com goleiro", () => {
  const entries = [{ payload: { meta: { season: "2026" }, data: [
    { player: { id: 10, name: "Atacante", detailedPosition: "ST" }, team: { name: "A" }, stats: { goals: 4, saves: 9, appearances: 10, yellowCards: 2 } },
    { player: { id: 11, name: "Goleiro", detailedPosition: "GK" }, team: { name: "B" }, stats: { goals: 0, saves: 20, appearances: 10, yellowCards: 1 } },
  ] } }];
  const players = collectComparablePlayers(entries);
  const html = renderComparison(players, 10, 11);
  assert.match(html, /Jogos/);
  assert.match(html, /Amarelos/);
  assert.doesNotMatch(html, /Defesas/);
  assert.doesNotMatch(html, /Finalizações/);
});

test("códigos e grupos de posição têm rótulos em português", () => {
  assert.equal(positionLabel("GK"), "Goleiro");
  assert.equal(positionLabel("DF"), "Defensor");
  assert.equal(positionLabel("midfielder"), "Meio-campista");
  assert.equal(positionLabel("ST"), "Centroavante");
});
