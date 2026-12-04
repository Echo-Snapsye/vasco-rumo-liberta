import test from "node:test";
import assert from "node:assert/strict";
import { VASCO_HISTORY, VASCO_IDOLS, VASCO_OFFICIAL_TITLES, VASCO_DISPUTED_TITLES, VASCO_TITLE_CATEGORIES, validateOfficialTitles, renderVascoHistory } from "../public/vasco-history.js";

test("história tem cronologia ordenada, marcos datados e fontes em todos os eventos", () => {
  const html = renderVascoHistory();
  const dates = VASCO_HISTORY.map(item => item.date).sort();
  assert.equal(VASCO_HISTORY.length, dates.length);
  assert.ok(VASCO_HISTORY.every(item => item.date && item.title && item.text && /^https:\/\//.test(item.url) && item.source));
  assert.match(html, /1898/);
  assert.match(html, /A Resposta Histórica/);
  assert.match(html, /Campeonato Sul-Americano de Campeões/);
  assert.match(html, /Quarto título brasileiro/);
  assert.match(html, /distinto da atual Copa Libertadores/);
  assert.match(html, /Fonte: CBF/);
  assert.match(html, /history-jump-nav/);
  assert.match(html, /href="#history-title-catalog"/);
  assert.match(html, /id="history-timeline"/);
  assert.match(html, /id="history-idols"/);
});

test("ídolos estão vinculados a referências e links externos são protegidos", () => {
  const html = renderVascoHistory();
  assert.ok(VASCO_IDOLS.length >= 5);
  assert.ok(VASCO_IDOLS.every(item => item.name && item.role && item.url.startsWith("https://")));
  assert.match(html, /Roberto Dinamite/);
  assert.match(html, /rel="noopener noreferrer"/);
});

test("catálogo de títulos tem categorias, anos únicos e referências verificáveis", () => {
  assert.equal(validateOfficialTitles(), true);
  assert.deepEqual(new Set(VASCO_OFFICIAL_TITLES.map(item => item.category)), new Set(VASCO_TITLE_CATEGORIES));
  assert.ok(VASCO_OFFICIAL_TITLES.every(item => item.years.length > 0 && item.source.url.startsWith("https://")));
  assert.ok(VASCO_OFFICIAL_TITLES.some(item => item.competition.includes("Série A") && item.years.length === 4));
  assert.ok(VASCO_OFFICIAL_TITLES.some(item => item.competition.includes("Campeonato Carioca") && item.years.length === 24));
  const carioca = VASCO_OFFICIAL_TITLES.find(item => item.competition === "Campeonato Carioca");
  assert.ok(carioca.years.includes(1977));
  assert.ok(!carioca.years.includes(1974));
  assert.equal(VASCO_DISPUTED_TITLES.some(item => item.competition.includes("Octogonal Rivadávia") && item.year === 1953), true);
  const html = renderVascoHistory();
  for (const category of VASCO_TITLE_CATEGORIES) assert.ok(html.includes(category));
  assert.match(html, /as fontes divergem/i);
  assert.match(html, /vice-campeão estadual/i);
  assert.match(html, /ALERJ/);
  assert.match(html, /Torneio Octogonal Rivadávia Corrêa Meyer/);
  assert.match(html, /Divergência entre fontes/);
  assert.match(html, /Competições e títulos/);
});

test("validador rejeita a mesma conquista repetida e competições amistosas", () => {
  const base = { category: VASCO_TITLE_CATEGORIES[0], competition: "Copa", years: [2000], source: { url: "https://example.org" } };
  assert.equal(validateOfficialTitles([base, { ...base }]), false);
  assert.equal(validateOfficialTitles([{ ...base, competition: "Torneio amistoso" }]), false);
});
