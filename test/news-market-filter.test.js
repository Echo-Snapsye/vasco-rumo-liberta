import test from "node:test";
import assert from "node:assert/strict";
import { renderNewsPortal } from "../public/news-ui.js";
import { newsArticlePath } from "../public/news-route.js";

const fixture = (slug, title, category, direction, player = null, stage = "Negociação") => ({
  id: `https://ge.globo.com/futebol/times/vasco/noticia/${slug}`,
  url: `https://ge.globo.com/futebol/times/vasco/noticia/${slug}`,
  title, category, source: "ge · fictício",
  publishedAt: "2026-12-03T20:00:00.000Z",
  market: direction ? { direction, stage, player, type: direction === "renewal" ? "Renovação" : direction === "negotiation" ? "Tratativa" : "" } : null,
});
const stories = [
  fixture("pro", "Reforço do profissional", "Mercado da bola", "arrival"),
  fixture("sports-exit", "Tchê Tchê fica fora de jogo e deve deixar o clube", "Profissional", "departure"),
  fixture("base", "Contratação Sub-20", "Categorias de base", "arrival"),
  fixture("women", "Contratação do futebol feminino", "Futebol feminino", "arrival"),
];
const marketSidebar = html => html.slice(html.indexOf('<section class="news-market-column">'));

test("painel mostra movimentos explícitos de Profissional ou Mercado e exclui Base/Feminino", () => {
  const allSidebar = marketSidebar(renderNewsPortal({ data: stories }, "Todas"));
  assert.match(allSidebar, /Reforço do profissional/);
  assert.match(allSidebar, /Tchê Tchê fica fora de jogo e deve deixar o clube/);
  assert.doesNotMatch(allSidebar, /Contratação Sub-20|Contratação do futebol feminino/);

  const professionalSidebar = marketSidebar(renderNewsPortal({ data: stories }, "Profissional"));
  assert.match(professionalSidebar, /Tchê Tchê fica fora de jogo e deve deixar o clube/);

  for (const category of ["Categorias de base", "Futebol feminino"]) {
    const sidebar = marketSidebar(renderNewsPortal({ data: stories }, category));
    assert.doesNotMatch(sidebar, /Contratação Sub-20|Contratação do futebol feminino/);
  }

  const marketSidebarHtml = marketSidebar(renderNewsPortal({ data: stories }, "Mercado da bola"));
  assert.match(marketSidebarHtml, /Reforço do profissional/);
  assert.doesNotMatch(marketSidebarHtml, /Contratação Sub-20|Contratação do futebol feminino/);
});

test("três painéis separam chegadas, saídas e negociações, deduplicam jogadores e isolam Base/Feminino", () => {
  const market = fixture("market", "Carlos Vinícius é aguardado no Vasco", "Mercado da bola", "arrival", "Carlos Vinícius", "Notícia da fonte");
  const sameMove = fixture("market-2", "Carlos Vinicius confirma acerto com o Vasco", "Mercado da bola", "arrival", "Carlos Vinicius", "Anunciado pela fonte");
  const exit = fixture("exit", "Tchê Tchê deve deixar o Vasco", "Profissional", "departure", "Tchê Tchê", "Rumor");
  const renewal = fixture("renewal", "Vasco acerta renovação com Mateus Carvalho", "Mercado da bola", "renewal", "Mateus Carvalho");
  const stay = fixture("stay", "Cuiabano negocia permanência no Vasco", "Mercado da bola", "renewal", "Cuiabano");
  const base = fixture("base-transfer", "Vasco Sub-20 anuncia chegada", "Categorias de base", "arrival", "Atleta da base", "Anunciado pela fonte");
  const women = fixture("women-transfer", "Vasco feminino anuncia contratação", "Futebol feminino", "arrival", "Atleta feminina", "Anunciado pela fonte");
  const roundup = fixture("roundup", "Contratações do Vasco para 2027: veja quem chega e quem sai", "Mercado da bola", null);
  roundup.marketMovements = [{ player: "Walace Falcão", direction: "departure", stage: "Anunciado pela fonte", type: "Empréstimo" }];
  const sidebar = html => html.slice(html.indexOf('<section class="news-market-column">'));
  const all = sidebar(renderNewsPortal({ data: [market, sameMove, exit, renewal, stay, base, women, roundup] }, "Todas"));
  const arrivals = all.slice(all.indexOf("arrivals-panel"), all.indexOf("departures-panel"));
  const departures = all.slice(all.indexOf("departures-panel"), all.indexOf("negotiations-panel"));
  const negotiations = all.slice(all.indexOf("negotiations-panel"));

  assert.equal((arrivals.match(/class="news-market-item"/g) || []).length, 1);
  assert.match(arrivals, /stage-reported">Anunciado pela fonte/);
  assert.match(arrivals, /Carlos Vinícius é aguardado|Carlos Vinicius confirma/);
  assert.match(arrivals, /Carlos Vinicius confirma acerto com o Vasco/);
  assert.doesNotMatch(arrivals, /Cuiabano|Mateus Carvalho/);
  assert.match(departures, /Tchê Tchê deve deixar o Vasco/);
  assert.match(departures, /Walace Falcão/);
  assert.match(departures, /Empréstimo/);
  assert.doesNotMatch(arrivals, /Walace Falcão/);
  assert.doesNotMatch(departures, /Cuiabano|Mateus Carvalho/);
  assert.match(negotiations, /Cuiabano/);
  assert.match(negotiations, /Mateus Carvalho/);
  assert.match(negotiations, /Renovação/);
  assert.doesNotMatch(all, /Atleta da base|Atleta feminina/);

  const negotiationFilter = sidebar(renderNewsPortal({ data: [market, sameMove, exit, renewal, stay, base, women, roundup] }, "Mercado da bola"));
  assert.match(negotiationFilter, /Cuiabano|Mateus Carvalho/);
  const professionalFilter = sidebar(renderNewsPortal({ data: [market, sameMove, exit, renewal, stay, base, women, roundup] }, "Profissional"));
  assert.match(professionalFilter, /Tchê Tchê/);
  assert.doesNotMatch(professionalFilter, /Cuiabano|Mateus Carvalho/);
});

test("os painéis consolidam nomes equivalentes, rejeitam nomes inválidos e mantêm direção e estágio em todos os filtros", () => {
  const broadCarlos = fixture("carlos-broad", "Grêmio Carlos Vinícius chega ao Vasco após a Copa", "Mercado da bola", "arrival", "Grêmio Carlos Vinícius", "Notícia da fonte");
  const clearCarlos = fixture("carlos-clear", "Carlos Vinícius confirma acerto com o Vasco", "Mercado da bola", "arrival", "Carlos Vinícius", "Anunciado pela fonte");
  const danielNamed = fixture("daniel-named", "Daniel Fuzato não permanece para 2027", "Mercado da bola", "departure", "Daniel Fuzato", "Notícia da fonte");
  const danielSecondSource = fixture("daniel-second", "Vasco traça perfil após saída de Daniel Fuzato", "Mercado da bola", "departure", "Daniel Fuzato", "Rumor");
  const tcheProfessional = fixture("tche-professional", "Tchê Tchê deve deixar o Vasco", "Profissional", "departure", "Tchê Tchê", "Rumor");
  const tcheRoundup = fixture("tche-roundup", "Movimentações do Vasco: Tchê Tchê pode sair", "Mercado da bola", null);
  tcheRoundup.marketMovements = [{ direction: "departure", stage: "Notícia da fonte", player: "Tchê Tchê", type: "Saída" }];
  const malformed = fixture("malformed", "Renovação do elenco", "Mercado da bola", null);
  malformed.marketMovements = [{ direction: "renewal", stage: "Negociação", player: "o Vasco e", type: "Tratativa" }];
  const data = [broadCarlos, clearCarlos, danielNamed, danielSecondSource, tcheProfessional, tcheRoundup, malformed];
  const sidebar = html => html.slice(html.indexOf('<section class="news-market-column">'));
  const all = sidebar(renderNewsPortal({ data }, "Todas"));
  const arrivals = all.slice(all.indexOf("arrivals-panel"), all.indexOf("departures-panel"));
  const departures = all.slice(all.indexOf("departures-panel"), all.indexOf("negotiations-panel"));

  assert.equal((arrivals.match(/class="news-market-item"/g) || []).length, 1);
  assert.match(arrivals, /news-market-player">Carlos Vinícius/);
  assert.match(arrivals, /Carlos Vinícius confirma acerto com o Vasco/);
  assert.match(arrivals, /news-market-related/);
  assert.match(arrivals, /Grêmio Carlos Vinícius chega ao Vasco/);
  assert.ok(arrivals.includes('href="' + newsArticlePath(broadCarlos) + '"'), "mantém o link da primeira fonte");
  assert.ok(arrivals.includes('href="' + newsArticlePath(clearCarlos) + '"'), "mantém o link da segunda fonte");
  assert.equal((departures.match(/class="news-market-item"/g) || []).length, 2);
  assert.match(departures, /Daniel Fuzato/);
  assert.doesNotMatch(departures, /news-market-player">o Vasco e/);
  assert.match(departures, /news-market-stage stage-rumor">Rumor/);
  assert.doesNotMatch(arrivals, /Tchê Tchê/);
  assert.doesNotMatch(all.slice(all.indexOf("negotiations-panel")), /Tchê Tchê/);
  assert.doesNotMatch(all, /news-market-player">o Vasco e/);

  const professional = sidebar(renderNewsPortal({ data }, "Profissional"));
  assert.equal((professional.match(/class="news-market-item"/g) || []).length, 1);
  assert.match(professional, /news-market-stage stage-rumor">Rumor/);
  assert.match(professional, /Tchê Tchê/);
  const allTcheCard = departures.split('<article class="news-market-item">').find(card => card.includes("Tchê Tchê")) || "";
  const professionalTcheCard = professional.split('<article class="news-market-item">').find(card => card.includes("Tchê Tchê")) || "";
  assert.match(allTcheCard, /stage-rumor/);
  assert.match(professionalTcheCard, /stage-rumor/);
});
