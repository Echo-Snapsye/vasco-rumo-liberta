import test from "node:test";
import assert from "node:assert/strict";
import { buildZoneLegend, getFormResults, getZoneInfo } from "../public/standings-ui.js";

test("mapeia as zonas a partir dos metadados da API", () => {
  assert.equal(getZoneInfo("copa-libertadores").className, "zone-direct");
  assert.equal(getZoneInfo("copa-libertadores-qualifiers").className, "zone-qualifiers");
  assert.equal(getZoneInfo("copa-sudamericana").className, "zone-sudamericana");
  assert.equal(getZoneInfo("relegation").className, "zone-relegation");
  assert.equal(getZoneInfo(null).className, "zone-neutral");
  assert.equal(getZoneInfo("future-zone").className, "zone-neutral");
  assert.match(getZoneInfo("future-zone").label, /future-zone/);
});

test("forma usa somente os resultados W/D/L informados pela API", () => {
  assert.deepEqual(getFormResults("WWWDL").map(item => item.className), [
    "form-win", "form-win", "form-win", "form-draw", "form-loss",
  ]);
  assert.deepEqual(getFormResults("wd" ).map(item => item.label), ["Vitória", "Empate"]);
  assert.deepEqual(getFormResults(null), []);
  assert.deepEqual(getFormResults("W?DL"), []);
});

test("zona e forma são campos independentes e não se substituem", () => {
  const row = { zone: "copa-sudamericana", form: "WWWLW" };
  assert.equal(getZoneInfo(row.zone).key, "sudamericana");
  assert.deepEqual(getFormResults(row.form).map(item => item.result), ["W", "W", "W", "L", "W"]);
  assert.deepEqual(getFormResults(row.zone), []);
});

test("gera faixas da legenda dinamicamente das zonas e posições recebidas", () => {
  const rows = [
    ...Array.from({ length: 5 }, (_, i) => ({ position: i + 1, zone: "copa-libertadores" })),
    ...Array.from({ length: 2 }, (_, i) => ({ position: i + 6, zone: "copa-libertadores-qualifiers" })),
    ...Array.from({ length: 6 }, (_, i) => ({ position: i + 8, zone: "copa-sudamericana" })),
    ...Array.from({ length: 3 }, (_, i) => ({ position: i + 14, zone: null })),
    ...Array.from({ length: 4 }, (_, i) => ({ position: i + 17, zone: "relegation" })),
  ];
  assert.deepEqual(buildZoneLegend(rows).map(({ label, ranks }) => [label, ranks]), [
    ["Libertadores", "1º–5º"],
    ["Qualificatórias da Libertadores", "6º–7º"],
    ["Sul-Americana", "8º–13º"],
    ["Sem classificação continental", "14º–16º"],
    ["Zona de rebaixamento", "17º–20º"],
  ]);
});
