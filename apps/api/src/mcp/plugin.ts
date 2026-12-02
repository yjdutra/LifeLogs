import { createHash, timingSafeEqual } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { criarServidorMcp } from "./servidor.js";

/** Hostnames de dev: só a própria máquina, em qualquer porta. */
export const HOSTS_LOCAIS = ["localhost", "127.0.0.1", "[::1]"] as const;

export interface OpcoesDoMcp {
  /**
   * Hostnames aceitos no header `Host`, sem porta (qualquer porta vale). IPv6 entre
   * colchetes, ex.: `[::1]`. Padrão: `HOSTS_LOCAIS`.
   */
  hostsPermitidos?: readonly string[];
  /**
   * Hostnames aceitos no header `Origin`, sem porta. Origin ausente sempre passa
   * (cliente não-browser). Padrão: a mesma lista de `hostsPermitidos`.
   */
  origensPermitidas?: readonly string[];
  /**
   * Chave secreta: com ela, todo pedido ao /mcp precisa de `Authorization: Bearer <token>`.
   * Sem ela, o /mcp fica aberto (só dev/test; em produção o env a exige).
   */
  token?: string;
  /** Relógio das ferramentas (testes controlam). Padrão: o do sistema. */
  relogio?: () => Date;
  /** `SIGNUP_EMAIL`: qual conta o agente usa se houver mais de uma (dev/teste). */
  emailDaConta?: string | undefined;
}

/** Erro no formato JSON-RPC, o que um cliente MCP entende (o REST usa `CorpoDeErro`). */
function erroJsonRpc(code: number, message: string) {
  return { jsonrpc: "2.0" as const, error: { code, message }, id: null };
}

/** Hostname de um `Host` (`exemplo.com:3333`) ou de uma `Origin` (`http://exemplo.com:3333`). */
function hostnameDe(valor: string, ehOrigin: boolean): string | null {
  try {
    const url = new URL(ehOrigin ? valor : `http://${valor}`);
    // Host com caminho, usuário etc. não é um Host válido.
    if (!ehOrigin && (url.pathname !== "/" || url.username || url.search || url.hash)) return null;
    return url.hostname;
  } catch {
    return null; // inclui `Origin: null`
  }
}

/**
 * Proteção contra DNS rebinding: sem ela, uma página em `evil.com` que resolve
 * para 127.0.0.1 falaria com o /mcp pelo browser. A opção do SDK no transporte
 * (`allowedHosts`) está obsoleta e compara `host:porta` exato; o middleware dele
 * é só para Express. Por isso a checagem é um hook aqui, antes de ler o corpo.
 */
function protecaoDeRebinding(hosts: ReadonlySet<string>, origens: ReadonlySet<string>) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    // Header cru: `request.host` seguiria X-Forwarded-Host se houver trustProxy.
    const host = request.headers.host;
    const hostname = host ? hostnameDe(host, false) : null;
    if (!hostname || !hosts.has(hostname)) {
      return reply.status(403).send(erroJsonRpc(-32000, `Host não permitido: ${host ?? "(ausente)"}`));
    }

    const origin = request.headers.origin;
    if (origin !== undefined) {
      const hostnameDaOrigin = hostnameDe(origin, true);
      if (!hostnameDaOrigin || !origens.has(hostnameDaOrigin)) {
        return reply.status(403).send(erroJsonRpc(-32000, `Origin não permitida: ${origin}`));
      }
    }
  };
}

/** SHA-256 deixa os dois lados com 32 bytes: `timingSafeEqual` exige o mesmo tamanho. */
const resumo = (valor: string) => createHash("sha256").update(valor, "utf8").digest();

/**
 * Chave secreta no `Authorization: Bearer`, até existir OAuth. Compara os resumos em
 * tempo constante, então nem o conteúdo nem o tamanho do token vazam pelo tempo de
 * resposta. Nunca registra o token nem o header no log.
 */
function exigirToken(token: string) {
  const esperado = resumo(token);
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const cabecalho = request.headers.authorization;
    // Esquema sem diferenciar maiúsculas (RFC 9110); o token é o resto, sem espaços nas pontas.
    const recebido = cabecalho?.match(/^Bearer[ \t]+(.+)$/i)?.[1]?.trim();
    if (recebido && timingSafeEqual(resumo(recebido), esperado)) return;

    request.log.warn({ motivo: recebido ? "token inválido" : "sem token" }, "mcp: 401");
    return reply
      .status(401)
      .header("www-authenticate", "Bearer")
      .send(erroJsonRpc(-32001, "Não autorizado: envie Authorization: Bearer <token>."));
  };
}

/** Só corpo que não é JSON é parse error; o resto dos 4xx do Fastify é pedido inválido. */
const ERROS_DE_PARSE = new Set(["FST_ERR_CTP_INVALID_JSON_BODY", "FST_ERR_CTP_EMPTY_JSON_BODY"]);

function metodoNaoPermitido(_request: unknown, reply: FastifyReply) {
  return reply
    .status(405)
    .header("allow", "POST")
    .send(erroJsonRpc(-32000, "Método não permitido: o /mcp é sem estado, use POST."));
}

/**
 * Servidor MCP em `/mcp`, Streamable HTTP **sem estado**: cada POST cria seu
 * par servidor + transporte e os fecha ao terminar. Sem sessão não há SSE de
 * volta (GET) nem encerramento (DELETE), por isso os dois respondem 405.
 *
 * Plugin encapsulado (sem `fastify-plugin`): o hook de Host/Origin e o error
 * handler valem só aqui, e os erros saem em JSON-RPC em vez do `CorpoDeErro` do REST.
 */
export async function rotasDoMcp(app: FastifyInstance, opcoes: OpcoesDoMcp = {}): Promise<void> {
  const normalizar = (lista: readonly string[]) => new Set(lista.map((h) => h.toLowerCase()));
  const hosts = normalizar(opcoes.hostsPermitidos ?? HOSTS_LOCAIS);
  const origens = normalizar(opcoes.origensPermitidas ?? opcoes.hostsPermitidos ?? HOSTS_LOCAIS);
  const relogio = opcoes.relogio ?? (() => new Date());
  // onRequest roda antes do parse do corpo: Host ruim ou pedido sem chave nem chega a
  // ser lido. Ordem: Host/Origin (403), depois a chave (401).
  app.addHook("onRequest", protecaoDeRebinding(hosts, origens));
  if (opcoes.token) app.addHook("onRequest", exigirToken(opcoes.token));

  app.setErrorHandler((error: FastifyError, request, reply) => {
    // Corpo rejeitado pelo Fastify antes do handler (JSON quebrado, 415, 413...).
    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
      const code = error.code && ERROS_DE_PARSE.has(error.code) ? -32700 : -32600;
      return reply.status(error.statusCode).send(erroJsonRpc(code, error.message));
    }
    request.log.error({ err: error }, "erro não tratado no /mcp");
    return reply.status(500).send(erroJsonRpc(-32603, "Erro interno"));
  });

  app.post("/mcp", async (request, reply) => {
    const servidor = criarServidorMcp({ relogio, emailDaConta: opcoes.emailDaConta, log: request.log });
    const transporte = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      // Resposta em JSON simples em vez de SSE: sem estado não há o que transmitir.
      enableJsonResponse: true,
    });

    // A resposta passa a ser escrita pelo transporte, direto no `reply.raw`.
    reply.hijack();
    reply.raw.on("close", () => {
      void transporte.close().catch(() => {});
      void servidor.close().catch(() => {});
    });

    try {
      await servidor.connect(transporte);
      await transporte.handleRequest(request.raw, reply.raw, request.body);
    } catch (error) {
      request.log.error({ err: error }, "falha ao atender o /mcp");
      if (!reply.raw.headersSent) {
        reply.raw.writeHead(500, { "content-type": "application/json" });
        reply.raw.end(JSON.stringify(erroJsonRpc(-32603, "Erro interno")));
      }
    }
  });

  app.get("/mcp", metodoNaoPermitido);
  app.delete("/mcp", metodoNaoPermitido);
}
