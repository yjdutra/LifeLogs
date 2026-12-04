import { carregarEnvLocal, urlDoBancoDeTeste } from "./banco-de-teste.js";

// `lib/env.ts` valida na importação. Isto roda antes de qualquer import da aplicação
// e aponta o DATABASE_URL para o banco de teste (lifelogs_test), nunca o de dev.
carregarEnvLocal();
process.env.DATABASE_URL = urlDoBancoDeTeste();
process.env.NODE_ENV = "test";
// A suíte não herda a chave nem os hosts do /mcp de um .env local: quem precisa
// deles passa as opções (ou usa vi.stubEnv) no próprio teste.
delete process.env.MCP_TOKEN;
delete process.env.MCP_ALLOWED_HOSTS;
// Idem para o e-mail do cadastro (testes passam `emailDeCadastro` no buildApp).
delete process.env.SIGNUP_EMAIL;
delete process.env.TRUST_PROXY_HOPS;
// Push: nenhum teste fala com o FCM (os que enviam injetam um remetente falso) e o relógio
// de fundo fica desligado (os testes chamam a volta com relógio próprio).
delete process.env.FCM_SERVICE_ACCOUNT_JSON;
delete process.env.LEMBRETES_ATIVOS;
