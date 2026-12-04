const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

export const VASCO_HISTORY = Object.freeze([
  { date: "1898-08-21", title: "Fundação do Club de Regatas Vasco da Gama", text: "A assembleia de instalação fundou o clube como agremiação de remo no Rio de Janeiro.", source: "Centro de Memória do Vasco", url: "https://media.vasco.com.br/static/2025/03/2_RV.pdf#page=6", kind: "Fundação" },
  { date: "1923", title: "Os Camisas Negras conquistam o Campeonato Carioca", text: "O Vasco venceu o campeonato com uma equipe formada por jogadores negros e de origem popular, marco da presença desses atletas no futebol carioca.", source: "CBF", url: "https://www.cbf.com.br/futebol-brasileiro/noticias/competicoes-campeonato-brasileiro-serie-b/a/vasco-celebra-seu-127-aniversario", kind: "Campanha marcante" },
  { date: "1924-04-07", title: "A Resposta Histórica", text: "Em ofício à AMEA, o clube recusou a exigência de excluir atletas e contestou o processo de investigação de sua condição social.", source: "Centro de Memória do Vasco", url: "https://media.vasco.com.br/static/2025/04/02_RV_V2_2025.pdf#page=8", kind: "Momento histórico" },
  { date: "1927-04-21", title: "Inauguração de São Januário", text: "O estádio foi inaugurado e tornou-se a casa do Vasco, construído com participação e recursos da torcida vascaína.", source: "Vasco da Gama", url: "https://vasco.com.br/vasco/vasco-atuara-com-homenagem-ao-aniversario-de-sao-januario-na-camisa-no-classico/", kind: "Estádio" },
  { date: "1948-03-14", title: "Campeão do Campeonato Sul-Americano de Campeões", text: "O Expresso da Vitória terminou invicto e garantiu o título após empate sem gols com o River Plate. Foi um torneio continental precursor, distinto da atual Copa Libertadores.", source: "Vasco da Gama", url: "https://vasco.com.br/vasco/vasco-conquistava-a-america-pela-primeira-vez-ha-75-anos/", kind: "Título internacional" },
  { date: "1974", title: "Primeiro título brasileiro", text: "O Vasco conquistou pela primeira vez o Campeonato Brasileiro; Roberto Dinamite foi um dos destaques daquela campanha.", source: "CBF", url: "https://www.cbf.com.br/futebol-brasileiro/noticias/competicoes-campeonato-brasileiro-serie-b/a/vasco-celebra-seu-127-aniversario", kind: "Campeonato Brasileiro" },
  { date: "1989", title: "Bicampeonato brasileiro", text: "O Vasco venceu o Campeonato Brasileiro de 1989, com gol de Sorato na decisão contra o São Paulo.", source: "CBF", url: "https://www.cbf.com.br/futebol-brasileiro/noticias/copa-brasil-masculino/a/quando-vasco-e-sao-paulo-decidiram-o-brasileirao", kind: "Campeonato Brasileiro" },
  { date: "1997", title: "Terceiro título brasileiro", text: "O clube voltou a conquistar o Campeonato Brasileiro, em decisão contra o Palmeiras.", source: "CBF", url: "https://www.cbf.com.br/futebol-brasileiro/noticias/campeonato-brasileiro-serie-a/a/as-historias-que-unem-vasco-e-palmeiras", kind: "Campeonato Brasileiro" },
  { date: "1998-08-26", title: "Conquista da Copa Libertadores", text: "No ano de seu centenário, o Vasco venceu a final contra o Barcelona de Guayaquil e conquistou a Libertadores.", source: "CONMEBOL", url: "https://gol.conmebol.com/sudamericana/pt-br/news/vasco-da-gama-busca-reconquistar-o-continente-com-conmebol-sul-americana", kind: "Título internacional" },
  { date: "2000", title: "Quarto título brasileiro", text: "O Vasco conquistou o Campeonato Brasileiro de 2000, temporada disputada como Copa João Havelange.", source: "CBF", url: "https://www.cbf.com.br/futebol-brasileiro/noticias/competicoes-campeonato-brasileiro-serie-b/a/vasco-celebra-seu-127-aniversario", kind: "Campeonato Brasileiro" },
  { date: "2000-12-20", title: "Campeão da Copa Mercosul", text: "Na decisão contra o Palmeiras, o Vasco reverteu desvantagem de três gols e venceu por 4 a 3; Romário marcou o gol decisivo.", source: "CONMEBOL", url: "https://gol.conmebol.com/sudamericana/pt-br/news/vasco-da-gama-busca-reconquistar-o-continente-com-conmebol-sul-americana", kind: "Título internacional" },
  { date: "2011-06-08", title: "Campeão da Copa do Brasil", text: "O Vasco conquistou a Copa do Brasil diante do Coritiba e garantiu vaga na Libertadores seguinte.", source: "CBF", url: "https://www.cbf.com.br/futebol-brasileiro/noticias/copa-brasil-masculino/a/vasco-campeao-da-copa-do-brasil-2011", kind: "Título nacional" },
]);

export const VASCO_IDOLS = Object.freeze([
  { name: "Roberto Dinamite", role: "Maior ídolo do clube; marcou época desde a estreia profissional em 1971 e participou da conquista brasileira de 1974.", url: "https://vasco.com.br/destaque/roberto-dinamite-esta-eternizado-no-estadio-de-sao-januario/" },
  { name: "Ademir Menezes", role: "Um dos principais nomes do Expresso da Vitória e artilheiro histórico do Vasco.", url: "https://vasco.com.br/futebol/queixada-completaria-90-anos-hoje-08-11/" },
  { name: "Barbosa", role: "Goleiro do Expresso da Vitória; suas defesas foram decisivas no título continental invicto de 1948.", url: "https://media.vasco.com.br/static/2025/03/15_RV.pdf#page=8" },
  { name: "Romário", role: "Ídolo vascaíno e autor do gol decisivo na final da Copa Mercosul de 2000.", url: "https://gol.conmebol.com/sudamericana/pt-br/news/vasco-da-gama-busca-reconquistar-o-continente-com-conmebol-sul-americana" },
  { name: "Edmundo", role: "Um dos nomes marcantes da campanha do Campeonato Brasileiro de 1997.", url: "https://vasco.com.br/futebol/caminho-do-tetra-vasco-inicia-era-de-ouro-com-a-conquista-do-tri/" },
  { name: "Juninho Pernambucano", role: "Ídolo histórico reconhecido pelo clube e integrante da geração de grandes conquistas dos anos 1990.", url: "https://vasco.com.br/futebol/vasco-lanca-painel-homenageando-idolos-historicos-do-club/" },
]);

const sourceLinks = Object.freeze({
  ge: { label: "ge", url: "https://ge.globo.com/futebol/times/vasco/especial/2024/01/17/c-titulos-do-vasco-veja-lista-de-conquistas-do-clube.ghtml" },
  archive: { label: "Arquivo anual de títulos do Vasco", url: "https://crvasco.com.br/index-28/" },
  netvasco: { label: "NETVASCO · títulos do time principal", url: "https://netvasco.com.br/historia/titulos/" },
  uol: { label: "UOL · títulos vascaínos", url: "https://www.uol.com.br/esporte/futebol/ultimas-noticias/2020/03/24/qual-e-o-maior-titulo-do-vasco-clube-tem-3-internacionais-e-38-locais.htm" },
  alerj: { label: "ALERJ · histórico do Vasco", url: "https://www3.alerj.rj.gov.br/lotus_notes/default.asp?id=3&url=L3NjcHJvMjMyNy5uc2YvMGM1YmY1Y2RlOTU2MDFmOTAzMjU2Y2FhMDAyMzEzMWIvNjU5ZDYwOTE4YTI1N2NjZDAzMjU4YTZlMDA0ZDU3M2I/T3BlbkRvY3VtZW50" },
});

const title = (category, competition, years, description, source = "archive", status = "Extinta") => ({
  category, competition, years, description, source: sourceLinks[source], status,
});

// Relação do futebol principal masculino. Torneios amistosos e invitacionais foram excluídos.
export const VASCO_OFFICIAL_TITLES = Object.freeze([
  title("Internacionais", "Campeonato Sul-Americano de Campeões", [1948], "Competição continental precursora, reconhecida pela CONMEBOL; distinta da atual Libertadores.", "uol"),
  title("Internacionais", "Copa Libertadores da América", [1998], "Título continental conquistado no ano do centenário.", "ge", "Atual"),
  title("Internacionais", "Copa Mercosul", [2000], "Competição continental extinta.", "ge"),
  title("Nacionais", "Campeonato Brasileiro Série A", [1974, 1989, 1997, 2000], "Quatro conquistas nacionais; a edição de 2000 foi disputada como Copa João Havelange.", "ge", "Atual"),
  title("Nacionais", "Copa do Brasil", [2011], "", "ge", "Atual"),
  title("Nacionais", "Campeonato Brasileiro Série B", [2009], "", "ge", "Atual"),
  title("Estaduais", "Campeonato Carioca", [1923, 1924, 1929, 1934, 1936, 1945, 1947, 1949, 1950, 1952, 1956, 1958, 1970, 1977, 1982, 1987, 1988, 1992, 1993, 1994, 1998, 2003, 2015, 2016], "24 títulos estaduais; 1974 foi vice-campeão, e a Taça Oscar Wright correspondeu ao segundo turno daquele estadual.", "ge", "Atual"),
  title("Estaduais", "Campeonato Estadual da Série B (2ª Divisão)", [1922], "Título do time principal na era amadora; não corresponde à Série B do Campeonato Brasileiro.", "archive"),
  title("Estaduais", "Taça Guanabara", [1965, 1976, 1977, 1986, 1987, 1990, 1992, 1994, 1998, 2000, 2003, 2016, 2019], "13 conquistas. Torneio estadual que em diferentes períodos integrou o Campeonato Carioca.", "ge", "Atual"),
  title("Estaduais", "Taça Rio", [1984, 1988, 1992, 1993, 1998, 1999, 2001, 2004, 2010, 2017, 2021], "11 conquistas. Turno estadual, cujo formato e peso variaram ao longo das edições.", "ge", "Atual"),
  title("Estaduais", "Copa Rio (estadual)", [1992, 1993], "Competição estadual; não confundir com torneios nacionais homônimos.", "archive"),
  title("Estaduais", "Taça José de Albuquerque", [1972], "Troféu oficial do Campeonato Carioca.", "archive"),
  title("Estaduais", "Troféu Pedro Novaes", [1973], "Troféu oficial do Campeonato Carioca.", "archive"),
  title("Estaduais", "Taça Oscar Wright da Silva", [1974], "Troféu oficial do Campeonato Carioca.", "archive"),
  title("Estaduais", "Taça Danilo Leal Carneiro", [1975], "Troféu oficial do Campeonato Carioca.", "archive"),
  title("Estaduais", "Taça Manoel do Nascimento Vargas Netto", [1977], "Troféu oficial do Campeonato Carioca.", "archive"),
  title("Estaduais", "Taça Gustavo de Carvalho", [1980], "Troféu oficial do Campeonato Carioca.", "archive"),
  title("Estaduais", "Taça Ney Cidade Palmeiro", [1981], "Troféu oficial do Campeonato Carioca.", "archive"),
  title("Estaduais", "Taça Brigadeiro Jerônimo Bastos", [1988], "Troféu oficial do Campeonato Carioca.", "archive"),
  title("Regionais", "Taça dos Campeões Estaduais Rio–São Paulo", [1936], "Torneio interestadual entre campeões estaduais.", "uol"),
  title("Regionais", "Torneio Rio–São Paulo", [1958, 1966, 1999], "Três títulos do torneio interestadual.", "ge", "Extinto"),
  title("Regionais", "Torneio João Havelange (RJ–SP)", [1993], "Torneio interestadual de primeira equipe, distinto do Brasileiro de 2000.", "netvasco"),
  title("Outros torneios oficiais", "Torneio Início do Campeonato Carioca", [1926, 1929, 1930, 1931, 1932, 1942, 1944, 1945, 1948, 1958], "Dez conquistas de competição oficial de jogos curtos organizada no âmbito estadual.", "archive"),
  title("Outros torneios oficiais", "Torneio Municipal do Rio de Janeiro", [1944, 1945, 1946, 1947], "Quatro conquistas de competição oficial entre clubes da cidade.", "archive"),
  title("Outros torneios oficiais", "Torneio Relâmpago", [1944, 1946], "Duas conquistas de torneio oficial de curta duração.", "archive"),
]);

export const VASCO_TITLE_CATEGORIES = Object.freeze(["Internacionais", "Nacionais", "Estaduais", "Regionais", "Outros torneios oficiais"]);

export const VASCO_DISPUTED_TITLES = Object.freeze([
  { competition: "Torneio Octogonal Rivadávia Corrêa Meyer", year: 1953, sources: [sourceLinks.alerj, sourceLinks.archive, sourceLinks.netvasco], note: "A ALERJ descreve o torneio como oficial da CBD. O arquivo anual do clube o coloca entre os amistosos internacionais; o NETVASCO o relaciona entre os títulos do time principal. Por não haver consenso entre as fontes consultadas, ele fica separado do catálogo oficial." },
]);

export function validateOfficialTitles(titles = VASCO_OFFICIAL_TITLES) {
  const keys = new Set();
  for (const item of titles) {
    if (!VASCO_TITLE_CATEGORIES.includes(item.category) || !item.competition || !item.years?.length || !item.source?.url) return false;
    for (const year of item.years) {
      const key = `${item.competition.toLocaleLowerCase("pt-BR")}:${year}`;
      if (keys.has(key)) return false;
      keys.add(key);
    }
    if (/amistos|invitation|friendship/i.test(item.competition)) return false;
  }
  return true;
}

export function renderVascoHistory() {
  const timeline = [...VASCO_HISTORY].sort((a,b) => a.date.localeCompare(b.date)).map(item => {
    const formattedDate = item.date.length === 4 ? item.date : new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${item.date}T12:00:00Z`));
    return `<article class="history-event"><time datetime="${esc(item.date)}">${esc(formattedDate)}</time><div><span class="history-kind">${esc(item.kind)}</span><h3>${esc(item.title)}</h3><p>${esc(item.text)}</p><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Fonte: ${esc(item.source)} ↗</a></div></article>`;
  }).join("");
  const idols = VASCO_IDOLS.map(item => `<article class="history-idol"><h3>${esc(item.name)}</h3><p>${esc(item.role)}</p><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Fonte histórica ↗</a></article>`).join("");
  const titleSections = VASCO_TITLE_CATEGORIES.map(category => {
    const entries = VASCO_OFFICIAL_TITLES.filter(item => item.category === category);
    const cards = entries.map(item => `<article class="history-title-card"><div class="history-title-heading"><span class="history-kind">${esc(item.status)}</span><span class="history-title-count">${item.years.length} ${item.years.length === 1 ? "título" : "títulos"}</span></div><h3>${esc(item.competition)}</h3><p class="history-title-years">${item.years.join(" · ")}</p>${item.description ? `<p>${esc(item.description)}</p>` : ""}<a href="${esc(item.source.url)}" target="_blank" rel="noopener noreferrer">Fonte: ${esc(item.source.label)} ↗</a></article>`).join("");
    return `<section class="history-title-category"><header><p class="eyebrow">CATÁLOGO OFICIAL</p><h3>${esc(category)}</h3></header><div class="history-title-grid">${cards}</div></section>`;
  }).join("");
  const disputed = VASCO_DISPUTED_TITLES.map(item => `<article class="history-title-card"><div class="history-title-heading"><span class="history-kind">Divergência entre fontes</span><span class="history-title-count">${item.year}</span></div><h3>${esc(item.competition)}</h3><p>${esc(item.note)}</p><div>${item.sources.map(source => `<a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.label)} ↗</a>`).join(" · ")}</div></article>`).join("");
  return `<div class="history-intro"><p class="eyebrow">MEMÓRIA CRUZMALTINA</p><h2>Uma história construída por muitas gerações</h2><p>Marcos selecionados do clube, com referências para consulta. A conquista de 1948 aparece com o nome oficial de sua competição e não é apresentada como a atual Copa Libertadores.</p></div><nav class="history-jump-nav" aria-label="Navegação da História do Vasco"><a href="#history-title-catalog">Catálogo de títulos</a><a href="#history-timeline">Linha do tempo</a><a href="#history-idols">Ídolos</a></nav><section id="history-title-catalog" class="history-title-catalog" aria-label="Títulos do futebol masculino do time principal"> <header><p class="eyebrow">TIME PRINCIPAL · FUTEBOL MASCULINO</p><h2>Competições e títulos</h2><p>Catálogo do time principal ao longo de sua história, incluindo títulos da era amadora. Torneios extintos estão identificados. Quando as fontes divergem sobre o caráter oficial de uma competição, a divergência é indicada no próprio registro.</p><p>O Campeonato Carioca de 1977 integra a relação dos 24 títulos estaduais. Em 1974, o Vasco venceu a Taça Oscar Wright (segundo turno), mas terminou vice-campeão estadual. Referências de conferência: <a href="${esc(sourceLinks.archive.url)}" target="_blank" rel="noopener noreferrer">arquivo anual do clube</a> · <a href="${esc(sourceLinks.netvasco.url)}" target="_blank" rel="noopener noreferrer">NETVASCO</a>.</p></header>${titleSections}<section class="history-title-category" aria-label="Conquistas com classificação divergente"><header><p class="eyebrow">REGISTRO HISTÓRICO</p><h3>Conquistas com classificação divergente</h3></header><div class="history-title-grid">${disputed}</div></section></section><section id="history-timeline" class="history-timeline" aria-label="Linha do tempo vascaína">${timeline}</section><section id="history-idols" class="history-idols"><header><p class="eyebrow">GRANDES NOMES</p><h2>Ídolos vascaínos</h2></header><div class="history-idol-grid">${idols}</div></section>`;
}
