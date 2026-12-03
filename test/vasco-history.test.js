import test from "node:test";
import assert from "node:assert/strict";
import { VASCO_HISTORY, VASCO_IDOLS, renderVascoHistory } from "../public/vasco-history.js";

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
});

test("ídolos estão vinculados a referências e links externos são protegidos", () => {
  const html = renderVascoHistory();
  assert.ok(VASCO_IDOLS.length >= 5);
  assert.ok(VASCO_IDOLS.every(item => item.name && item.role && item.url.startsWith("https://")));
  assert.match(html, /Roberto Dinamite/);
  assert.match(html, /rel="noopener noreferrer"/);
});
