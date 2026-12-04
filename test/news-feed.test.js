import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyMarket,
  classifyNewsCategory,
  extractOgImage,
  extractRssImage,
  isVascoNews,
  parseNewsFeed,
} from "../news-feed.js";

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>ge Vasco</title>
  <item><title>Vasco acerta contratação de reforço</title><link>https://ge.globo.com/futebol/times/vasco/noticia/2026/12/02/reforco.ghtml?utm_source=rss</link><guid>item-1</guid><pubDate>Wed, 02 Dec 2026 21:34:44 -0000</pubDate><description><![CDATA[O Vasco avançou na negociação.]]></description></item>
  <item><title>Vasco acerta contratação de reforço</title><link>https://ge.globo.com/futebol/times/vasco/noticia/2026/12/02/reforco.ghtml</link><guid>item-duplicate</guid><pubDate>Wed, 02 Dec 2026 21:34:44 -0000</pubDate><description>Mesma notícia com rastreador removido.</description></item>
  <item><title>Quartas da Copinha Feminina: veja os horários</title><link>https://ge.globo.com/futebol/times/vasco/noticia/2026/12/02/copinha.ghtml</link><pubDate>Wed, 02 Dec 2026 18:00:00 -0000</pubDate><description>Confira os horários da rodada.</description></item>
  <item><title>Vasco vence o Vitória em São Januário</title><link>https://ge.globo.com/futebol/times/vasco/noticia/2026/12/02/vitoria.ghtml</link><pubDate>not-a-date</pubDate><description>Resumo.</description></item>
  <item><title>Vasco é destaque</title><link>https://example.com/noticia</link><pubDate>Wed, 02 Dec 2026 17:00:00 -0000</pubDate></item>
</channel></rss>`;

test("lê RSS, valida datas e retém apenas notícias identificadas com o Vasco", async () => {
  const feed = await parseNewsFeed(xml, Date.parse("2026-12-02T22:00:00Z"));
  assert.equal(feed.title, "ge Vasco");
  assert.equal(feed.data.length, 1);
  assert.equal(feed.data[0].title, "Vasco acerta contratação de reforço");
  assert.equal(feed.data[0].publishedAt, "2026-12-02T21:34:44.000Z");
  assert.equal(feed.data[0].category, "Mercado da bola");
  assert.equal(feed.data[0].market.direction, "arrival");
  assert.equal(feed.data[0].market.stage, "Negociação");
  assert.equal(feed.data[0].description, "O Vasco avançou na negociação.");
  assert.equal(feed.data[0].source, "ge");
});

test("descrição do RSS é tratada como texto e limitada para não reproduzir matéria integral", async () => {
  const longDescription = "Resumo editorial fornecido pelo RSS. ".repeat(100);
  const longFeed = `<?xml version="1.0"?><rss version="2.0"><channel><title>ge Vasco</title><item><title>Vasco atualiza informações</title><link>https://ge.globo.com/futebol/times/vasco/noticia/descricao.ghtml</link><pubDate>Wed, 02 Dec 2026 21:34:44 -0000</pubDate><description><![CDATA[${longDescription}]]></description></item></channel></rss>`;
  const parsed = await parseNewsFeed(longFeed);
  assert.ok(parsed.data[0].description.length <= 420);
  assert.ok(parsed.data[0].description.endsWith("…"));
  assert.doesNotMatch(parsed.data[0].description, /<[^>]*>/);
});

test("a filtragem exige menção clara ao Vasco no título ou início do resumo", () => {
  assert.equal(isVascoNews({ title: "Vasco enfrenta o Vitória" }), true);
  assert.equal(isVascoNews({ title: "Partida tem horários definidos", contentSnippet: "O Vasco joga nesta rodada." }), true);
  assert.equal(isVascoNews({ title: "Partida define os classificados da rodada", contentSnippet: `${"A rodada terá confrontos decisivos. ".repeat(8)}O Vasco também joga neste fim de semana.` }), false);
  assert.equal(isVascoNews({ title: "Quartas da Copinha Feminina", contentSnippet: "Datas e horários da competição." }), false);
});

test("classifica os assuntos do RSS sem atribuir categoria profissional por padrão", () => {
  const cases = [
    ["Vasco vence o Botafogo no Brasileirão", "", "Profissional"],
    ["Vasco negocia contratação de atacante", "", "Mercado da bola"],
    ["Vasco Sub-20 anuncia contratação de meia", "", "Categorias de base"],
    ["Vasco feminino anuncia contratação de goleira", "", "Futebol feminino"],
    ["Torcida do Vasco promove campanha solidária", "", "Torcida"],
    ["SAF do Vasco divulga balanço financeiro", "", "Gestão"],
    ["Vasco é citado em levantamento nacional", "", null],
  ];
  for (const [title, description, expected] of cases) {
    assert.equal(classifyNewsCategory(title, description), expected, title);
  }
});

test("classifica notícias de contratação da base e renovações sem misturar categorias", () => {
  assert.equal(classifyNewsCategory("Vasco anuncia contratação para o Sub-17"), "Categorias de base");
  assert.equal(classifyNewsCategory("Vasco renova contrato de lateral"), "Mercado da bola");
  assert.equal(classifyNewsCategory("Equipe feminina do Vasco vence clássico"), "Futebol feminino");
  assert.deepEqual(classifyMarket("Vasco renova contrato de lateral"), { direction: "renewal", stage: "Notícia da fonte" });
});

test("o parser preserva as seis categorias e deixa temas sem sinal editorial sem classificação", async () => {
  const stories = [
    ["Vasco vence o Botafogo no Brasileirão", "Profissional"],
    ["Vasco negocia contratação de atacante", "Mercado da bola"],
    ["Vasco Sub-20 anuncia contratação de meia", "Categorias de base"],
    ["Vasco feminino anuncia contratação de goleira", "Futebol feminino"],
    ["Torcida do Vasco promove campanha solidária", "Torcida"],
    ["SAF do Vasco divulga balanço financeiro", "Gestão"],
    ["Vasco é citado em levantamento nacional", null],
  ];
  const items = stories.map(([title], index) => `<item><title>${title}</title><link>https://ge.globo.com/futebol/times/vasco/noticia/categoria-${index}.ghtml</link><pubDate>Wed, 02 Dec 2026 21:3${index}:44 -0000</pubDate></item>`).join("");
  const parsed = await parseNewsFeed(`<?xml version="1.0"?><rss version="2.0"><channel><title>ge Vasco</title>${items}</channel></rss>`);
  assert.deepEqual(parsed.data.map(item => item.category), stories.slice().reverse().map(([, category]) => category));
});

test("não classifica rumores, negociações e anúncios como o mesmo estágio", () => {
  assert.deepEqual(classifyMarket("Vasco tem interesse em atacante"), { direction: "arrival", stage: "Rumor" });
  assert.deepEqual(classifyMarket("Vasco negocia contratação de atacante"), { direction: "arrival", stage: "Negociação" });
  assert.deepEqual(classifyMarket("Vasco anuncia contratação de atacante"), { direction: "arrival", stage: "Anunciado pela fonte" });
  assert.deepEqual(classifyMarket("Jogador deixa o Vasco"), { direction: "departure", stage: "Notícia da fonte" });
  assert.equal(classifyMarket("Vasco avalia elenco para 2027"), null);
  assert.deepEqual(classifyMarket("Vasco renova contrato de lateral"), { direction: "renewal", stage: "Notícia da fonte" });
});

test("aceita imagens HTTPS do RSS e Open Graph, rejeita protocolos inseguros", () => {
  assert.equal(extractRssImage({ enclosure: { url: "https://s2-ge.glbimg.com/foto.jpg" } }), "https://s2-ge.glbimg.com/foto.jpg");
  const html = `<meta content="https://s2-ge.glbimg.com/vasco.jpg?a=1&amp;b=2" property="og:image">`;
  assert.equal(extractOgImage(html, "https://ge.globo.com/noticia"), "https://s2-ge.glbimg.com/vasco.jpg?a=1&b=2");
  assert.equal(extractOgImage(`<meta property='og:image' content='javascript:alert(1)'>`, "https://ge.globo.com/"), null);
  assert.equal(extractRssImage({ enclosure: { url: "data:image/png;base64,AA" } }), null);
});
