import test from "node:test";
import assert from "node:assert/strict";
import { formatNewsDate, renderNewsArticle, renderNewsPortal, renderHomeNewsHighlights } from "../public/news-ui.js";
import { findNewsArticle, newsArticlePath, newsSlugFromPath } from "../public/news-route.js";

const sample = Array.from({ length: 8 }, (_, index) => ({
  id: `https://ge.globo.com/futebol/times/vasco/noticia/${index}`,
  title: index === 0 ? "Vasco negocia reforço" : `Vasco notícia ${index}`,
  url: `https://ge.globo.com/futebol/times/vasco/noticia/${index}`,
  source: "ge",
  publishedAt: new Date(Date.UTC(2026, 11, 2, 20 - index)).toISOString(),
  category: index === 0 ? "Mercado da bola" : "Profissional",
  imageUrl: index === 0 ? "https://s2-ge.glbimg.com/vasco.jpg" : null,
  market: index === 0 ? { direction: "arrival", stage: "Negociação" } : null,
}));

test("portal mostra manchete, quatro secundárias, lista cronológica, mercado e placeholders", () => {
  const html = renderNewsPortal({ data: sample });
  assert.match(html, /Vasco negocia reforço/);
  assert.equal((html.match(/class="news-secondary"/g) || []).length, 4);
  assert.equal((html.match(/class="news-latest-item"/g) || []).length, 3);
  assert.match(html, /Chegadas/);
  assert.match(html, /Negociação/);
  assert.match(html, /stage-negotiation/);
  assert.match(html, /Imagem não disponível/);
  assert.match(html, /news-latest-image/);
  assert.match(html, /<strong>12:00<\/strong>/);
  assert.match(html, /news-lead-kicker/);
  assert.match(html, /Ler no ge/);
  assert.match(html, /data-news-category="Mercado da bola"/);
  assert.ok(html.indexOf("Vasco notícia 5") < html.indexOf("Vasco notícia 6"));
});

test("home reutiliza manchetes do mesmo feed, mantém links internos e resumo seguro", () => {
  const html = renderHomeNewsHighlights({ data: sample });
  assert.equal((html.match(/class="home-news-item/g) || []).length, 3);
  assert.match(html, /Vasco negocia reforço/);
  assert.match(html, /href="\/noticias\//);
  assert.match(html, /Negociação/);
  assert.match(html, /Imagem não disponível/);
  assert.match(renderHomeNewsHighlights({ data: [] }), /Nenhuma notícia do Vasco/);
});

test("mercado conserva rumores como rumores e distingue saída, sem rotular como confirmação", () => {
  const rumors = [{ ...sample[0], market: { direction: "arrival", stage: "Rumor" } }, { ...sample[1], category: "Mercado da bola", market: { direction: "departure", stage: "Notícia da fonte" } }];
  const html = renderNewsPortal({ data: rumors });
  assert.match(html, /stage-rumor/);
  assert.match(html, /Rumor/);
  assert.match(html, /stage-source/);
  assert.match(html, /Saídas/);
  assert.doesNotMatch(html, /Anunciado pela fonte/);
});

test("lista cronológica mostra o estágio de mercado apenas quando fornecido pela fonte", () => {
  const items = sample.slice(0, 7).map(item => ({ ...item, market: null }));
  items[5] = { ...items[5], market: { direction: "arrival", stage: "Rumor" } };
  const html = renderNewsPortal({ data: items });
  assert.match(html, /class="news-market-stage stage-rumor news-latest-market-stage"/);
  assert.match(html, /Rumor/);
  const noStage = renderNewsPortal({ data: sample.map(item => ({ ...item, market: null })) });
  assert.doesNotMatch(noStage, /news-latest-market-stage/);
});

test("renderização escapa texto e não duplica item nas faixas editoriais", () => {
  const item = { ...sample[0], title: "Vasco <script>alert(1)</script>" };
  const html = renderNewsPortal({ data: [item] });
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /Vasco &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test("datas são exibidas em horário de Brasília e datas inválidas têm fallback", () => {
  assert.match(formatNewsDate("2026-12-02T20:00:00.000Z"), /17:00/);
  assert.equal(formatNewsDate("bad-date"), "Data não informada");
});

test("manchetes geram URLs internas estáveis, resolvíveis após abrir ou atualizar a página", () => {
  const item = sample[0];
  const url = newsArticlePath(item);
  assert.match(url, /^\/noticias\/vasco-negocia-reforco-[a-z0-9]+$/);
  const slug = newsSlugFromPath(url);
  assert.equal(findNewsArticle(sample, slug), item);
  assert.equal(findNewsArticle(sample, "noticia-removida-abc123"), null);
  assert.equal(newsSlugFromPath("/noticias/slug/extra"), null);
  const portal = renderNewsPortal({ data: sample });
  assert.match(portal, new RegExp(`href="${url}"`));
});

test("página interna mostra resumo fornecido, crédito e botão externo para a fonte", () => {
  const item = { ...sample[0], description: "Resumo fornecido pelo RSS <sem copiar matéria>" };
  const html = renderNewsArticle(item);
  assert.match(html, /news-reading-article/);
  assert.match(html, /Resumo fornecido pelo RSS &lt;sem copiar matéria&gt;/);
  assert.match(html, /Vasco negocia reforço/);
  assert.match(html, /Ler matéria completa no ge/);
  assert.match(html, /href="https:\/\/ge\.globo\.com\/futebol\/times\/vasco\/noticia\/0" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /Voltar às notícias/);
});

test("notícia removida do RSS tem estado vazio tratado, sem link externo inventado", () => {
  const html = renderNewsArticle(null);
  assert.match(html, /Esta notícia não está mais no feed/);
  assert.match(html, /Voltar ao portal de notícias/);
  assert.doesNotMatch(html, /target="_blank"/);
  const error = renderNewsArticle(null, "Serviço temporariamente indisponível.");
  assert.match(error, /news-retry-button/);
});

test("filtros isolam categorias, atualizam quantidades e mantêm manchete e painel no filtro", () => {
  const make = (slug, title, category, market = null) => ({
    ...sample[0], id: "https://ge.globo.com/futebol/times/vasco/noticia/" + slug,
    url: "https://ge.globo.com/futebol/times/vasco/noticia/" + slug, title, category, market,
  });
  const feed = [
    ...Array.from({ length: 6 }, (_, index) => make("prof-" + index, "Profissional jogo " + index, "Profissional")),
    make("mercado", "Mercado contratação profissional", "Mercado da bola", { direction: "arrival", stage: "Negociação" }),
    make("base", "Base Sub-20 contratação", "Categorias de base", { direction: "arrival", stage: "Negociação" }),
    make("feminino", "Feminino contratação", "Futebol feminino", { direction: "arrival", stage: "Rumor" }),
    make("torcida", "Torcida campanha", "Torcida"),
    make("gestao", "Gestão SAF", "Gestão"),
    make("unknown", "Assunto não classificado", null),
  ];
  const categories = ["Profissional", "Mercado da bola", "Categorias de base", "Futebol feminino", "Torcida", "Gestão"];
  for (const category of categories) {
    const html = renderNewsPortal({ data: feed }, category);
    assert.match(html, new RegExp('data-news-category="' + category + '"[^>]*aria-pressed="true"'));
    for (const item of feed) {
      if (item.category === category) assert.ok(html.includes(item.title), "missing " + item.title + " in " + category);
      else assert.ok(!html.includes(item.title), "leaked " + item.title + " into " + category);
    }
    if (category !== "Mercado da bola") assert.doesNotMatch(html, /Mercado contratação profissional/);
  }
  const all = renderNewsPortal({ data: feed }, "Todas");
  for (const item of feed) assert.ok(all.includes(item.title));
  assert.match(all, /Sem categoria/);
  assert.match(all, /data-news-category="Profissional"[^>]*>Profissional <span>6<\/span>/);
  assert.match(all, /data-news-category="Mercado da bola"[^>]*>Mercado da bola <span>1<\/span>/);
});
