import test from "node:test";
import assert from "node:assert/strict";
import { PLAYER_RANKINGS, renderRanking, renderSquad } from "../public/statistics-ui.js";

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
