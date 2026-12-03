# Vasco: Rumo à Libertadores

Site responsivo para acompanhar o Vasco no Brasileirão Série A: classificação, próximos jogos, resultados recentes e matriz automática da próxima rodada.

## Executar localmente

Requer Node.js 20 ou mais recente.

```sh
npm install
$env:RAPIDAPI_KEY="sua-chave" # PowerShell; não adicione o valor ao repositório
npm start
```

Abra `http://localhost:3000`. No macOS/Linux, defina `RAPIDAPI_KEY` com o mecanismo privado de variáveis de ambiente da sua shell.

## Variáveis de ambiente

| Variável | Necessária | Finalidade |
| --- | --- | --- |
| `RAPIDAPI_KEY` | Sim | Chave RapidAPI usada somente pelo servidor. |
| `RAPIDAPI_HOST` | Não | Host RapidAPI; padrão `brasileirao-serie-a.p.rapidapi.com`. |
| `BRASILEIRAO_SEASON` | Não | Temporada consultada; padrão `2026`. |
| `PORT` | Não | Porta HTTP; o Render fornece esse valor automaticamente. |
| `ADMIN_PANEL_USER` | Não | Usuário do painel privado de uso RapidAPI. Sem ambos os campos de admin, o painel fica desativado. |
| `ADMIN_PANEL_PASSWORD` | Não | Senha do Basic Auth do painel; configure somente no ambiente privado do Render. |

O MCP do Codex e o serviço hospedado são processos separados. A configuração MCP não injeta a chave no Render. No painel do serviço Render, adicione `RAPIDAPI_KEY` em **Environment** e use o valor da chave RapidAPI. A chave não fica no HTML, JavaScript, logs, ZIP ou GitHub.

## Render

O serviço é Node/Express e serve os arquivos de `public/` pelo mesmo processo. Configure o Build Command como `npm install` e o Start Command como `npm start`. O endpoint de health check é `/api/health`. Faça o deploy somente depois de definir `RAPIDAPI_KEY` no ambiente do serviço.

## API e dados

O servidor usa os endpoints do host RapidAPI do Brasileirão:

- `GET /standings?season=2026`
- `GET /teams?season=2026`
- `GET /matches/next?season=2026`
- `GET /matches/live?season=2026` (somente perto do horário dos jogos)
- `GET /matches?season=2026&status=finished&limit=100&page=n` (paginação conforme o total informado pela API)
- `GET /matches/{id}` — detalhes de uma partida, consultados somente quando alguém pede a escalação.

As respostas são `{ "data": [...], "meta": {...} }`. A classificação fornece pontos, vitórias, gols e saldo; jogos fornecem `homeTeam`, `awayTeam`, `score`, `status`, `kickoff` e `round`. A integração foi conferida com respostas HTTP 200 para classificação, clubes, próximos jogos e resultados.

## Monitor privado da RapidAPI

Configure `ADMIN_PANEL_USER` e `ADMIN_PANEL_PASSWORD` no ambiente do Render para ativar `/admin/rapidapi`. O navegador solicita autenticação HTTP Basic por HTTPS. Sem as duas variáveis, tanto a página quanto a rota de dados ficam desativadas. Use uma senha forte e exclusiva, que não seja a chave da RapidAPI. O painel lê apenas contadores internos e não consulta o provedor.

A contabilização fica centralizada no ponto em que o servidor inicia uma chamada ao host RapidAPI. Registra endpoint, horário, status HTTP, falhas e 429. Cache-hit, cache-miss, chamadas concorrentes compartilhadas e tentativas bloqueadas localmente são contadores separados; tentativas bloqueadas não saem do servidor e não contam como chamadas externas. A projeção mensal é uma estimativa baseada na média observada desde o início do processo no mês.

O serviço Render atual não tem banco de dados nem disco persistente configurado. Por isso o monitor e o limitador mantêm seus dados somente na memória: reinício, deploy ou troca de instância zera o histórico e o contador não substitui a medição mensal oficial da RapidAPI. O painel pode contar somente este processo e não inclui outros consumidores da chave ou de outras instâncias. O contador local não recupera consumo anterior e não deve ser interpretado como saldo oficial da assinatura.

O cache fica no servidor, compartilha consultas simultâneas e limita atualizações manuais. A classificação e os próximos jogos têm cache-base de 12 horas fora da janela de partidas; quando existe jogo ao vivo ou a até três horas do início/fim, ambos caem para 15 minutos. O feed ao vivo tem cache de 10 minutos, resultados completos de 12 horas e times de 24 horas. Essa janela curta em dias de jogo preserva a sincronização sem consultar o provedor em cada atualização da página. Se a RapidAPI responder 429, o servidor aplica espera crescente e mostra uma mensagem segura. Quando existir dado anterior, ele continua disponível como cópia em cache.

O limitador local usa o calendário `America/Sao_Paulo` e estes níveis: até 349 chamadas permite o fluxo normal; de 350 a 424 exibe alerta; de 425 a 474 bloqueia novas consultas de rankings, elenco, perfis e escalações; de 475 a 499 mantém apenas classificação, próximos jogos e placares ao vivo, bloqueando resultados históricos e dados não essenciais; a partir de 500 bloqueia todas as novas chamadas externas. Dados válidos em cache continuam sendo servidos e cópias anteriores podem aparecer identificadas como desatualizadas. O painel `/admin/rapidapi` mostra a faixa atual e tentativas barradas. Essa proteção é de melhor esforço por processo: após reinício ou com vários processos, o contador pode subestimar o uso real; confira o painel oficial RapidAPI antes de considerar a franquia disponível.

Estimativa de cota no cenário sem jogos próximos: duas cargas diárias de classificação, duas de próximos jogos, uma de times e duas cargas diárias do arquivo de resultados. Com 380 resultados paginados em blocos de 100, isso equivale a até 13 chamadas/dia ou cerca de 390 chamadas em 30 dias. As janelas de jogos e o endpoint ao vivo podem acrescentar chamadas; rankings sob demanda acrescentam até uma chamada por ranking por dia (nove rankings + elenco = até 300/mês se tudo for aberto diariamente), e perfis acrescentam uma por jogador novo em cada janela de cache de 24h. Portanto, abrir tudo diariamente pode ultrapassar 500; o site não pré-carrega esses recursos e o consumo depende do uso. A estimativa não é uma garantia de cota e não inclui outros consumidores da mesma assinatura.

Os detalhes de escalação usam cache individual por partida: 10 minutos para jogos ainda não iniciados, 2 minutos durante partidas ao vivo ou no intervalo e 24 horas para jogos encerrados/cancelados. Consultas simultâneas para o mesmo jogo compartilham uma única chamada. A interface só solicita esses detalhes quando o botão **Ver escalação** é acionado e mantém os dados carregados ao fechar e reabrir a área. A API entrega formação, titulares, banco, posição e número; o endpoint não informa técnico nem confirmação oficial, então o site não os inventa.

## Notícias

A aba **Notícias** busca o RSS público do ge para Vasco apenas quando é aberta. O backend valida e filtra manchetes com referência explícita ao Vasco, normaliza links para eliminar URLs repetidas e remove títulos iguais publicados no intervalo de 24 horas. O feed e as requisições simultâneas compartilham cache de 15 minutos; as imagens Open Graph das cinco matérias em destaque ficam em cache por 24 horas. Se o RSS não tiver imagem ou os metadados não puderem ser lidos, a interface mostra um espaço neutro. As matérias continuam na fonte original por link, sem copiar o texto integral.

A coluna de mercado só lista itens quando o título indica chegada ou saída. O estágio diferencia rumor, negociação, anúncio pela fonte e notícia sem estágio explícito; não representa por conta própria uma confirmação oficial. A categoria, fonte, data e hora são exibidas junto a cada notícia. Este recurso consulta apenas o feed e páginas públicas do ge; não chama a RapidAPI.

Cada título do portal aponta para uma página interna em `/noticias/{slug}`. A página individual localiza a notícia no mesmo payload do RSS cacheado, exibe somente título, imagem e descrição fornecidos pela fonte (resumo limitado a 420 caracteres), credita o ge e encaminha para o artigo original. Se o item sair do feed, a página mostra uma explicação e um caminho de volta; se a fonte estiver indisponível, oferece nova tentativa. O servidor devolve a aplicação para a rota interna, permitindo abrir, atualizar e compartilhar o endereço sem uma nova integração externa.

Rode `npm test` para validar a leitura RSS, filtro Vasco, deduplicação, datas, imagens, falha da fonte, cache da rota e renderização do portal, além dos testes das funcionalidades existentes.

## Estatísticas de jogadores

A aba **Estatísticas** usa a temporada 2026 e busca somente a seleção que o usuário abrir. Rankings disponíveis: `GET /stats/top-scorers`, `/stats/top-assists`, `/stats/expected-goals`, `/stats/expected-assists`, `/stats/shots`, `/stats/key-passes`, `/stats/tackles`, `/stats/saves` e `/stats/cards`. Cada um tem cache independente de 24 horas e compartilha chamadas simultâneas. O elenco usa `GET /teams/{id}/squad`; o ID do Vasco é resolvido a partir da lista de clubes já cacheada por 24 horas, sem uma consulta adicional quando ela estiver válida.

O uso máximo da área, se todos os nove rankings e o elenco forem abertos após cada expiração diária, é de 10 chamadas por dia (aproximadamente 300 em 30 dias). O consumo real depende das seleções feitas e não há atualização automática por minuto. Campos que a API não informa aparecem como indisponíveis; valores ausentes não são substituídos por estimativas.

Rankings e atletas do elenco abrem perfis em `/jogadores/{id}`. O detalhe usa `GET /players/{id}?season=2026` somente quando o perfil é aberto e fica em cache por 24 horas, com consultas simultâneas compartilhadas. Filtros e comparador atuam localmente sobre os dados já carregados. O payload de rankings não inclui posição do jogador; nesse caso o filtro de posição é desativado e explicado, enquanto o elenco pode ser filtrado normalmente. A comparação ignora métricas ausentes e só reúne registros marcados para a mesma temporada 2026.

Estimativa de consumo da área: até 10 chamadas/dia (cerca de 300 em 30 dias) se todos os rankings e o elenco forem selecionados diariamente, mais uma chamada por perfil novo aberto em cada janela de cache de 24 horas. Filtros, comparador e História do Vasco não fazem chamadas à RapidAPI. A quantidade final de consultas de perfil depende dos jogadores abertos; o sistema não pré-carrega atletas nem rankings.

## História do Vasco

A aba histórica é conteúdo estático no projeto, sem RapidAPI. A linha do tempo e os cards de ídolos incluem links ao Centro de Memória do Vasco, ao site oficial do clube, à CBF e à CONMEBOL. O Campeonato Sul-Americano de Campeões de 1948 é identificado por seu nome histórico e distinguido da atual Copa Libertadores. A lista do Carioca foi corrigida para incluir 1977 e excluir 1974 (vice-campeonato; naquele ano o Vasco conquistou a Taça Oscar Wright, do segundo turno). O Octogonal Rivadávia Corrêa Meyer de 1953 está separado dos títulos de classificação consensual: a ALERJ o descreve como oficial da CBD, enquanto o arquivo anual do clube o coloca na coluna de amistosos; o NETVASCO também o registra entre títulos do time principal. A interface mostra as referências e a divergência sem somá-lo como título oficial incontestado.

## Matriz de cenários

A matriz combina, no navegador, todas as combinações vitória/empate/derrota dos jogos da próxima rodada que envolvem o Vasco ou clubes próximos ao 7º lugar. A paginação evita criar milhares de linhas no DOM de uma vez. Jogos que não estão pendentes deixam de ser cenários; a tabela e a lista de resultados recebidas da API permanecem como fonte dos fatos.

Os resultados futuros não têm placares conhecidos. Por isso, o cálculo não inventa gols nem saldo: projeta pontos e vitórias e sinaliza empates em que critérios posteriores podem mudar a ordem. Os critérios da Série A 2026 são pontos, vitórias, saldo de gols, gols pró, confronto direto (quando aplicável), cartões vermelhos, cartões amarelos e sorteio. A API não fornece todos os dados necessários para prever esses critérios depois de placares futuros ainda desconhecidos.

## Rotas do site

- `GET /api/health` — saúde do servidor.
- `GET /api/status` — temporada, provedor e presença da variável de chave (sem revelar seu valor).
- `GET /admin/rapidapi` — painel interno; exige `ADMIN_PANEL_USER` e `ADMIN_PANEL_PASSWORD`.
- `GET /api/admin/rapidapi-usage` — métricas internas; mesma autenticação e sem segredos.
- `GET /api/standings`, `GET /api/teams`.
- `GET /api/statistics/{ranking}` — ranking permitido, sempre para a temporada 2026.
- `GET /api/teams/vasco/squad` — elenco sob demanda para a temporada 2026.
- `GET /api/players/{id}` — perfil detalhado, sob demanda, com cache independente de 24 horas.
- `GET /api/matches/next`, `GET /api/matches/recent`.
- `GET /api/matches/{id}/lineup` — busca sob demanda os detalhes em `GET /matches/{id}`.
- `GET /noticias/{slug}` — entrega a aplicação na rota da página individual; o cliente resolve a notícia pelo RSS em cache.
- `GET /jogadores/{id}` — entrega a aplicação na página individual do jogador, inclusive ao atualizar ou compartilhar a URL.
- `GET /api/news` — RSS do ge para o Vasco, cacheado por 15 minutos no servidor.
- `GET /api/scenarios` — dados-base para a matriz local.
- `POST /api/refresh` — atualiza tabela e agenda dentro da prioridade da franquia; resultados históricos são mantidos em cache a partir de 475 chamadas. Há limite global local de uma atualização manual a cada 15 minutos.

Rode `npm test` para validar todas as funcionalidades e rotas.
