import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { env } from "./lib/env.js";
import { type CorpoDeErro, ErroDeDominio } from "./lib/erros.js";
import { ErroDeSaida } from "./lib/saida.js";
import { rotasDoMcp } from "./mcp/plugin.js";
import { rotasDoSistema } from "./rotas/sistema.js";

/**
 * O log padrão do Fastify não inclui headers; isto é a segunda trava, caso alguém
 * registre um objeto com eles. A chave do /mcp nunca vai para o log.
 */
const REDACAO = {
  paths: ["headers.authorization", "*.headers.authorization"],
  censor: "[redigido]",
};

/** Onde escrever o log (testes capturam as linhas). */
export interface DestinoDoLog {
  write(linha: string): void;
}

export interface OpcoesDoApp {
  /** Com destino, loga tudo (nível trace) nele, mesmo em teste. */
  destinoDoLog?: DestinoDoLog;
  /** Sobrepõe a chave do /mcp que vem do env (testes). */
  mcpToken?: string;
}

function opcoesDeLog(destino?: DestinoDoLog) {
  if (destino) return { level: "trace", stream: destino, redact: REDACAO };
  if (env.isTest) return false;
  if (env.isProd) return { level: "info", redact: REDACAO };
  return {
    level: "debug",
    redact: REDACAO,
    // "SYS:" = hora local da máquina; sem ele o pino-pretty mostra UTC.
    transport: { target: "pino-pretty", options: { translateTime: "SYS:HH:MM:ss" } },
  };
}

export async function buildApp(opcoes: OpcoesDoApp = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: opcoesDeLog(opcoes.destinoDoLog) });

  const erroInterno = (): CorpoDeErro => ({
    error: { code: "INTERNAL_ERROR", message: "Erro interno" },
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    // Saída do domínio fora do contrato (`validarSaida`): bug nosso, nunca 422.
    if (error instanceof ErroDeSaida) {
      request.log.error({ err: error, issues: error.cause }, "saída fora do contrato");
      return reply.status(500).send(erroInterno());
    }

    // Só a entrada é validada com `schema.parse` (rotas e domínio): ZodError = cliente.
    if (error instanceof ZodError) {
      const body: CorpoDeErro = {
        error: {
          code: "VALIDATION_ERROR",
          message: "Dados inválidos",
          issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      };
      return reply.status(422).send(body);
    }

    if (error instanceof ErroDeDominio) {
      const body: CorpoDeErro = { error: { code: error.code, message: error.message } };
      return reply.status(error.statusCode).send(body);
    }

    // 4xx do próprio Fastify (JSON malformado, media type): erro do cliente.
    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
      const body: CorpoDeErro = { error: { code: "VALIDATION_ERROR", message: error.message } };
      return reply.status(error.statusCode).send(body);
    }

    request.log.error({ err: error }, "erro não tratado");
    return reply.status(500).send(erroInterno());
  });

  app.setNotFoundHandler((_request, reply) => {
    const body: CorpoDeErro = { error: { code: "NOT_FOUND", message: "Rota não encontrada" } };
    return reply.status(404).send(body);
  });

  await app.register(rotasDoSistema);
  // /health fica fora do plugin: público, sem chave nem checagem de Host.
  // TODO(mcp): OAuth. Hoje o /mcp usa uma chave fixa (MCP_TOKEN, obrigatória em produção);
  // trocar por OAuth (refresh longo) que identifique o usuário.
  const hosts = env.MCP_ALLOWED_HOSTS; // ausente = HOSTS_LOCAIS do plugin
  await app.register(rotasDoMcp, {
    hostsPermitidos: hosts,
    origensPermitidas: hosts,
    token: opcoes.mcpToken ?? env.MCP_TOKEN,
  });

  return app;
}
