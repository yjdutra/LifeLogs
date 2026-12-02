Servidor MCP em `POST /mcp` (Streamable HTTP, sem estado), chamando `src/dominio/` direto.

- `plugin.ts`: rota Fastify; um par servidor + transporte por requisição. GET e DELETE dão 405.
  Hook `onRequest` contra DNS rebinding: `Host` e `Origin` (se houver) só com hostname da lista
  (`hostsPermitidos` / `origensPermitidas`, padrão localhost, 127.0.0.1 e [::1] em qualquer porta),
  senão 403 / -32000. A lista vem de `MCP_ALLOWED_HOSTS` (app.ts).
  Com `token` (`MCP_TOKEN`, obrigatória em produção), outro hook `onRequest` exige
  `Authorization: Bearer <token>`, comparado em tempo constante (SHA-256 + `timingSafeEqual`);
  sem/errado: 401 / -32001 com `WWW-Authenticate: Bearer`. Nunca logar o token nem o header.
  Corpo recusado pelo Fastify: JSON inválido -32700, demais 4xx -32600.
- `servidor.ts`: fábrica do `McpServer`, registra tudo de `ferramentas/`.
- `ferramentas/`: uma ferramenta por arquivo, exportando `registrar*`, listada em `ferramentas/index.ts`.

Sem regra de negócio nem Prisma aqui (`tests/camadas.test.ts` confere). Ainda sem OAuth (a chave fixa é provisória).
