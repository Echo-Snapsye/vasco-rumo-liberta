import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyMarket,
  classifyNewsCategory,
  extractMarketPlayer,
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

test("corrige os exemplos de classificação incorreta vistos na auditoria", () => {
  const examples = [
    ["Atuações do Vasco no Brasileirão 2026: veja quem foi bem e quem foi mal", "Resumo secundário cita contratação de reforços.", "Profissional"],
    ["Administrador judicial questiona aumento de salários no Vasco", "O texto menciona proposta por jogador.", "Gestão"],
    ["Andrés Gómez é desfalque no Vasco contra o Vitória", "Há uma referência secundária à equipe Sub-20.", "Profissional"],
    ["Escalação do Vasco: Pedro Emanuel terá desfalques na defesa", "A base também é citada.", "Profissional"],
    ["Sem Libertadores, Vasco terá despedidas e definição de orçamento", "", "Gestão"],
    ["Cuiabano, do Vasco, doa uniformes para times de aldeia indígena", "Futebol feminino aparece apenas como menção lateral.", null],
    ["Contratações do Vasco para 2027: veja quem chega e quem sai", "Torcida acompanha o planejamento.", "Mercado da bola"],
    ["Em negociações com o Vasco, Cuiabano revela desejo de permanecer", "A diretoria acompanha o caso.", "Mercado da bola"],
    ["G-7 ou G-8? Veja cenários para o Vasco", "A diretoria é mencionada depois.", "Profissional"],
  ];
  for (const [title, description, expected] of examples) {
    assert.equal(classifyNewsCategory(title, description), expected, title);
  }
  assert.equal(classifyMarket(examples[0][0], examples[0][1]), null);
  assert.equal(classifyMarket(examples[1][0], examples[1][1]), null);
  assert.equal(classifyMarket(examples[5][0], examples[5][1]), null);
});

test("as seis categorias exigem evidência do assunto principal e resolvem conflitos", () => {
  const examples = [
    ["Vasco vence o Botafogo no Brasileirão", "", "Profissional"],
    ["Vasco Sub-20 anuncia contratação de meia", "", "Categorias de base"],
    ["Vasco Sub-17 vence o clássico", "", "Categorias de base"],
    ["Vasco feminino anuncia contratação de goleira", "", "Futebol feminino"],
    ["Equipe feminina do Vasco vence clássico", "", "Futebol feminino"],
    ["Torcida do Vasco promove campanha solidária", "", "Torcida"],
    ["Torcedores do Vasco organizam caravana para apoiar o time", "", "Torcida"],
    ["SAF do Vasco divulga balanço financeiro", "", "Gestão"],
    ["Justiça questiona aumento salarial no Vasco", "", "Gestão"],
    ["Vasco negocia contratação de atacante", "", "Mercado da bola"],
    ["Vasco renova contrato de lateral", "", "Mercado da bola"],
    ["Cuiabano, do Vasco, doa uniformes para times de aldeia", "", null],
    ["Torcida aparece em análise sobre atuações do Vasco", "", "Profissional"],
    ["Vasco é citado em levantamento nacional", "", null],
    ["A diretoria acompanha o elenco", "", "Gestão"],
    ["Vasco comenta a temporada", "A equipe Sub-20 do Vasco disputa competição de base.", "Categorias de base"],
  ];
  for (const [title, description, expected] of examples) {
    assert.equal(classifyNewsCategory(title, description), expected, title);
  }
});

test("o painel de mercado recebe apenas transferências e itens sem classificação ficam fora", async () => {
  const examples = [
    ["Atuações do Vasco no Brasileirão", "O resumo cita propostas por atacantes.", "Profissional"],
    ["Vasco Sub-17 anuncia contratação de goleiro", "", "Categorias de base"],
    ["Vasco feminino anuncia contratação de goleira", "", "Futebol feminino"],
    ["Torcida do Vasco protesta contra diretoria", "", "Torcida"],
    ["Questionamento judicial sobre salários do Vasco", "Há rumores de contratação no elenco.", "Gestão"],
    ["Vasco anuncia contratação de zagueiro", "", "Mercado da bola"],
    ["Cuiabano doa uniformes para times de aldeia", "Futebol feminino aparece como assunto lateral.", null],
    ["Vasco é mencionado em pesquisa nacional", "Sem contexto verificável.", null],
  ];
  for (const [title, description, expected] of examples) {
    assert.equal(classifyNewsCategory(title, description), expected, title);
    if (expected !== "Mercado da bola") assert.equal(classifyMarket(title, description), null, title);
  }
  assert.deepEqual(classifyMarket("Vasco anuncia contratação de zagueiro"), { direction: "arrival", stage: "Anunciado pela fonte" });
  assert.deepEqual(classifyMarket("De saída do Grêmio, Carlos Vinícius é aguardado no Vasco"), { direction: "arrival", stage: "Notícia da fonte" });
});

test("o parser só anexa metadados de mercado às notícias editoriais de mercado", async () => {
  const examples = [
    ["Atuações do Vasco no Brasileirão: veja quem foi bem", "O resumo menciona contratações de reforços.", "Profissional"],
    ["Administrador judicial questiona salários do Vasco", "Também cita propostas por atletas.", "Gestão"],
    ["Cuiabano, do Vasco, doa uniformes para times de aldeia", "Futebol feminino surge como menção lateral.", null],
    ["Vasco Sub-20 anuncia contratação de meia", "", "Categorias de base"],
    ["Vasco anuncia contratação de zagueiro", "", "Mercado da bola"],
  ];
  const items = examples.map(([title, description], i) =>
    "<item><title>" + title + "</title><link>https://ge.globo.com/futebol/times/vasco/noticia/regressao-" + i + ".ghtml</link><pubDate>Wed, 02 Dec 2026 21:3" + i + ":44 -0000</pubDate><description>" + description + "</description></item>",
  ).join("");
  const xml = '<?xml version="1.0"?><rss version="2.0"><channel><title>ge Vasco</title>' + items + '</channel></rss>';
  const parsed = await parseNewsFeed(xml);
  const byTitle = new Map(parsed.data.map(item => [item.title, item]));
  for (const [title, , category] of examples) {
    assert.equal(byTitle.get(title)?.category ?? null, category, title);
    if (category !== "Mercado da bola") assert.equal(byTitle.get(title)?.market ?? null, null, title);
  }
  assert.deepEqual(byTitle.get(examples[4][0]).market, { direction: "arrival", stage: "Anunciado pela fonte" });
});


test("reconhece saídas explícitas nos exemplos reais da auditoria", () => {
  const examples = [
    "Vasco anuncia saída de Cuesta, que volta para o Galatasaray",
    "Rojas volta para a Colômbia e não joga mais pelo Vasco",
    "Spinelli volta a ser relacionado, mas não deve permanecer no Vasco",
  ];
  for (const title of examples) {
    assert.equal(classifyNewsCategory(title), "Mercado da bola", title);
    assert.equal(classifyMarket(title)?.direction, "departure", title);
  }
});

test("só atribui direção quando o movimento está claro", () => {
  assert.equal(classifyMarket("Vasco oficializa empréstimo de Walace Falcão ao Bangu")?.direction, "departure");
  assert.equal(classifyMarket("Vasco não subirá proposta por Jair, e Tchê Tchê está fora dos planos"), null);
  assert.equal(classifyNewsCategory("Vasco não subirá proposta por Jair, e Tchê Tchê está fora dos planos"), "Mercado da bola");
  assert.equal(classifyNewsCategory("Contratações do Vasco para 2027: veja quem chega, quem fica e quem vai embora"), "Mercado da bola");
  assert.equal(classifyMarket("Contratações do Vasco para 2027: veja quem chega, quem fica e quem vai embora"), null);
});

test("o assunto do título vence chamadas secundárias de outra categoria", () => {
  const title = "Vasco monitora outros nomes para o meio-campo além de Lucas Rodrigues";
  const description = "Lucas Rodrigues, do Goiás, fez belo gol pela seleção sub-20 contra a Dinamarca. O Vasco monitora o mercado para reforçar o elenco profissional.";
  assert.equal(classifyNewsCategory(title, description), "Mercado da bola");
  assert.equal(classifyMarket(title, description), null);
});

test("notícias criminais de atletas não viram Gestão por conterem Justiça ou prisão", () => {
  const title = "Entenda a decisão da Justiça do ES que determinou prisão de David, do Vasco, e Hayner";
  const description = "A Justiça decretou a prisão preventiva dos atletas em investigação criminal.";
  assert.equal(classifyNewsCategory(title, description), null);
  assert.equal(classifyMarket(title, description), null);
});

test("o parser rejeita matérias centradas em outros clubes com Vasco como adversário ou menção lateral", async () => {
  const items = [
    ["Flamengo anuncia demissão do técnico do Sub-17 após goleada sofrida por 5 a 0 para o Vasco", "https://ge.globo.com/futebol/times/flamengo/noticia/flamengo-demite-tecnico.ghtml"],
    ["Leila admite atuar em outro clube, mas nega relação com a SAF do Vasco", "https://ge.globo.com/futebol/times/palmeiras/noticia/leila-saf.ghtml"],
    ["Vasco x Flamengo: onde assistir e escalações", "https://ge.globo.com/rj/futebol/brasileirao-serie-a/noticia/vasco-x-flamengo.ghtml"],
  ];
  const parsedItems = items.map(([title, link], i) =>
    "<item><title>" + title + "</title><link>" + link + "</link><pubDate>Wed, 02 Dec 2026 21:3" + i + ":44 -0000</pubDate><description>O Vasco entra em campo nesta rodada.</description></item>",
  ).join("");
  const xml = '<?xml version="1.0"?><rss version="2.0"><channel><title>ge Vasco</title>' + parsedItems + "</channel></rss>";
  const parsed = await parseNewsFeed(xml);
  assert.deepEqual(parsed.data.map(item => item.title), [items[2][0]]);
});

test("metadados de mercado não inferem chegada em saída ou em lista geral de movimentações", () => {
  assert.deepEqual(classifyMarket("Vasco oficializa empréstimo de Walace Falcão ao Bangu")?.direction, "departure");
  assert.equal(classifyMarket("Vasco não subirá proposta por Jair, e Tchê Tchê está fora dos planos"), null);
  assert.equal(classifyMarket("Contratações do Vasco para 2027: veja quem chega, quem fica e quem vai embora"), null);
  assert.equal(classifyMarket("Vasco anuncia contratação de zagueiro")?.direction, "arrival");
});


test("movimentações explícitas no título geram direção sem substituir a categoria editorial", () => {
  const fuzato = "Daniel Fuzato não permanece para 2027, e Vasco traça perfil por novo goleiro no mercado";
  assert.equal(classifyNewsCategory(fuzato), "Mercado da bola");
  assert.equal(classifyMarket(fuzato)?.direction, "departure");

  const tcheTche = "Tchê Tchê fica fora de jogo do Vasco e deve deixar o clube em 2027";
  assert.equal(classifyNewsCategory(tcheTche), "Profissional");
  assert.deepEqual(classifyMarket(tcheTche), { direction: "departure", stage: "Rumor" });
});

test("negociação para Cuiabano permanecer é renovação, sem chegada ou saída presumida", () => {
  const title = "Em negociações com o Vasco, Cuiabano revela desejo de permanecer no clube";
  assert.equal(classifyNewsCategory(title), "Mercado da bola");
  assert.deepEqual(classifyMarket(title), { direction: "renewal", stage: "Negociação" });
  assert.notEqual(classifyMarket(title)?.direction, "arrival");
  assert.notEqual(classifyMarket(title)?.direction, "departure");
});

test("matéria integrada sobre Marta, Sub-17 e profissional não cai automaticamente em Base", () => {
  const title = "Clube que revelou Marta, Vasco colhe frutos de investimento e tem resultados do sub-17 ao profissional";
  const description = "No feminino, clube alcançou acesso à elite e está no mata-mata da Copinha.";
  assert.equal(classifyNewsCategory(title, description), null);
  assert.equal(classifyMarket(title, description), null);
});

test("metadado explícito de saída pode coexistir com Profissional sem usar menção secundária", async () => {
  const title = "Tchê Tchê fica fora de jogo do Vasco e deve deixar o clube em 2027";
  const description = "Volante será ausência contra o Bragantino por opção técnica. Carlos Cuesta foi liberado para deixar o Vasco.";
  const xml = '<?xml version="1.0"?><rss version="2.0"><channel><title>ge Vasco</title><item><title>' + title + '</title><link>https://ge.globo.com/futebol/times/vasco/noticia/tche-tche.ghtml</link><pubDate>Fri, 04 Dec 2026 12:00:00 -0000</pubDate><description>' + description + '</description></item></channel></rss>';
  const parsed = await parseNewsFeed(xml);
  assert.equal(parsed.data[0].category, "Profissional");
  assert.equal(parsed.data[0].market?.direction, "departure");

  assert.equal(classifyMarket("Atuações do Vasco no Brasileirão", "Resumo secundário: Daniel Fuzato deixará o clube."), null);
});

test("extração estruturada identifica Walace Falcão como empréstimo de saída sem varrer menções soltas", async () => {
  const title = "Contratações do Vasco para 2027: veja quem chega, quem fica e quem vai embora";
  const description = "Quem chega Carlos Vinícius: o centroavante assinou pré-contrato. Quem fica Mateus Carvalho: volante renovou contrato até 2029. Quem sai Walace Falcão: defensor foi emprestado ao Bangu para 2027.";
  const xml = `<?xml version="1.0"?><rss version="2.0"><channel><title>ge Vasco</title><item><title>${title}</title><link>https://ge.globo.com/futebol/times/vasco/noticia/movimentacoes-2027.ghtml</link><pubDate>Fri, 04 Dec 2026 14:34:06 -0000</pubDate><description><![CDATA[${description}]]></description></item></channel></rss>`;
  const parsed = await parseNewsFeed(xml);
  const movements = parsed.data[0].marketMovements;
  assert.deepEqual(movements.map(({ player, direction, type }) => ({ player, direction, type })), [
    { player: "Carlos Vinícius", direction: "arrival", type: "Contratação" },
    { player: "Mateus Carvalho", direction: "renewal", type: "Renovação" },
    { player: "Walace Falcão", direction: "departure", type: "Empréstimo" },
  ]);
  assert.equal(movements.find(movement => movement.player === "Walace Falcão")?.stage, "Anunciado pela fonte");
});

test("matérias de Carlos Vinícius identificam a mesma pessoa e reconhecem a confirmação da chegada", async () => {
  const titles = [
    "De saída do Grêmio, Carlos Vinícius é aguardado no Vasco após final da Copa do Brasil",
    "Carlos Vinicius confirma saída do Grêmio, e Renato entrega acerto com o Vasco",
  ];
  const items = titles.map((title, index) => `<item><title>${title}</title><link>https://ge.globo.com/futebol/times/vasco/noticia/carlos-${index}.ghtml</link><pubDate>Fri, 04 Dec 2026 1${index}:34:06 -0000</pubDate><description>Com pré-contrato assinado, o atacante reforça o Vasco.</description></item>`).join("");
  const parsed = await parseNewsFeed(`<?xml version="1.0"?><rss version="2.0"><channel><title>ge Vasco</title>${items}</channel></rss>`);
  const movementByTitle = new Map(parsed.data.map(item => [item.title, item.marketMovements[0]]));
  assert.equal(movementByTitle.get(titles[0]).player, "Carlos Vinícius");
  assert.equal(movementByTitle.get(titles[1]).player, "Carlos Vinicius");
  assert.deepEqual([...movementByTitle.values()].map(movement => movement.direction), ["arrival", "arrival"]);
  assert.equal(movementByTitle.get(titles[0]).stage, "Notícia da fonte");
  assert.equal(movementByTitle.get(titles[1]).stage, "Anunciado pela fonte");
});

test("listas estruturadas não extraem jogadores das categorias de base ou do futebol feminino", async () => {
  const title = "Contratações do Vasco para 2027: veja quem chega e quem sai";
  const description = "Quem chega Phillipe Gabriel: defensor foi contratado para o Sub-20. Quem sai Sophia Lara: atleta foi contratada para a equipe feminina.";
  const xml = '<?xml version="1.0"?><rss version="2.0"><channel><title>ge Vasco</title><item><title>' + title + '</title><link>https://ge.globo.com/futebol/times/vasco/noticia/lista-segura.ghtml</link><pubDate>Fri, 04 Dec 2026 16:34:06 -0000</pubDate><description><![CDATA[' + description + ']]></description></item></channel></rss>';
  const parsed = await parseNewsFeed(xml);
  assert.deepEqual(parsed.data[0].marketMovements, []);
});

test("extração de jogadores reconhece as duas notícias de saída de Daniel e rejeita conectivos", async () => {
  const titles = [
    "Daniel Fuzato não permanece para 2027, e Vasco traça perfil por novo goleiro no mercado",
    "Vasco traça perfil por novo goleiro após saída de Daniel Fuzato",
    "Com negociação travada, Jair fica distante de renovação com o Vasco e recebe sondagens",
  ];
  const items = titles.map((title, index) =>
    "<item><title>" + title + "</title><link>https://ge.globo.com/futebol/times/vasco/noticia/player-name-" + index + ".ghtml</link><pubDate>Fri, 04 Dec 2026 12:0" + index + ":00 -0000</pubDate><description>Resumo.</description></item>",
  ).join("");
  const parsed = await parseNewsFeed('<?xml version="1.0"?><rss version="2.0"><channel><title>ge Vasco</title>' + items + "</channel></rss>");
  const byTitle = new Map(parsed.data.map(item => [item.title, item]));
  for (const title of titles.slice(0, 2)) {
    const movement = byTitle.get(title).marketMovements[0];
    assert.equal(movement.player, "Daniel Fuzato");
    assert.equal(movement.direction, "departure");
  }
  const Jair = byTitle.get(titles[2]).marketMovements[0];
  assert.equal(Jair.player, "Jair");
  assert.equal(Jair.direction, "renewal");
  assert.notEqual(Jair.player, "o Vasco e");
  assert.equal(extractMarketPlayer("Renova com o Vasco e busca um goleiro"), null);
});
