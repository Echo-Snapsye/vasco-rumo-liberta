VASCO — RUMO À LIBERTADORES | PROJETO REINICIADO

Esta é uma estrutura nova. O código antigo da API-Football foi removido.

ARQUIVOS
- server.js: servidor e rotas de dados
- public/index.html: página
- public/style.css: visual
- public/script.js: atualização e renderização
- .env.example: exemplo de configuração (não contém chave real)

CONFIGURAÇÃO NO RENDER
1. Envie/substitua os arquivos deste ZIP no repositório.
2. No Render, abra o serviço e vá em Environment.
3. Crie DADOS_FUTEBOL_KEY com sua chave atual/rotacionada.
4. Opcionalmente configure DADOS_FUTEBOL_BASE_URL e BRASILEIRAO_SEASON.
5. Faça deploy e teste /api/status.

A chave deve ficar somente nas variáveis de ambiente do Render, nunca no ZIP, HTML ou GitHub.

API e endpoints adotados com base no material público da Dados Futebol:
- /v1/campeonatos
- /v1/campeonatos/{id}/tabela
- /v1/campeonatos/{id}/partidas
- /v1/partidas/ao-vivo

A API pode ajustar seus parâmetros/formatos; se retornar erro, consulte a documentação atual do fornecedor.

MATRIZ VISUAL: a aba Cenários usa automaticamente os jogos pendentes próximos ao Vasco e mostra os resultados hipotéticos em colunas, com a projeção de 7º e 8º lugares. Não exige seleção manual. A atualização depende dos dados disponíveis no provedor.
