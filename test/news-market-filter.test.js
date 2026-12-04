import test from "node:test";
import assert from "node:assert/strict";
import { renderNewsPortal } from "../public/news-ui.js";

const fixture = (slug, title, category, direction) => ({
  id: `https://ge.globo.com/futebol/times/vasco/noticia/${slug}`,
  url: `https://ge.globo.com/futebol/times/vasco/noticia/${slug}`,
  title, category, source: "ge · fictício",
  publishedAt: "2026-12-03T20:00:00.000Z",
  market: direction ? { direction, stage: "Negociação" } : null,
});
const stories = [
  fixture("pro", "Reforço do profissional", "Mercado da bola", "arrival"),
  fixture("base", "Contratação Sub-20", "Categorias de base", "arrival"),
  fixture("women", "Contratação do futebol feminino", "Futebol feminino", "arrival"),
];
const marketSidebar = html => html.slice(html.indexOf('<section class="news-market-column">'));

test("painel de mercado só exibe notícias da categoria Mercado da bola", () => {
  const allSidebar = marketSidebar(renderNewsPortal({ data: stories }, "Todas"));
  assert.match(allSidebar, /Reforço do profissional/);
  assert.doesNotMatch(allSidebar, /Contratação Sub-20|Contratação do futebol feminino/);

  for (const category of ["Categorias de base", "Futebol feminino"]) {
    const sidebar = marketSidebar(renderNewsPortal({ data: stories }, category));
    assert.doesNotMatch(sidebar, /Contratação Sub-20|Contratação do futebol feminino/);
  }

  const marketSidebarHtml = marketSidebar(renderNewsPortal({ data: stories }, "Mercado da bola"));
  assert.match(marketSidebarHtml, /Reforço do profissional/);
  assert.doesNotMatch(marketSidebarHtml, /Contratação Sub-20|Contratação do futebol feminino/);
});
