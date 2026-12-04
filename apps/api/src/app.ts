import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import { ZodError } from "zod";
import { ligarRelogioDosLembretes } from "./lembretes.js";
import { env } from "./lib/env.js";
import { type CorpoDeErro, ErroDeDominio } from "./lib/erros.js";
import { criarRemetenteFcm, type RemetenteDePush } from "./lib/fcm.js";
import { ErroDeSaida } from "./lib/saida.js";
import { rotasDoMcp } from "./mcp/plugin.js";
import { rotasDaAgenda } from "./rotas/agenda.js";
import { exigirLogin, type Relogio } from "./rotas/autenticacao.js";
import { rotasDeConta, rotasPublicasDeConta } from "./rotas/conta.js";
import { rotasDeDispositivos } from "./rotas/dispositivos.js";
import { rotasDeHabitos } from "./rotas/habitos.js";
import { rotasDoSistema } from "./rotas/sistema.js";

/**
 * O log padrão do Fastify não inclui headers; isto é a segunda trava, caso alguém
 * registre um objeto com eles. A chave do /mcp nunca vai para o log.
 */
const REDACAO = {
  paths: ["headers.authorization", "*.headers.authorization"],
  censor: "[redigido]",
};

/** `DELETE /devices/<token>` → `/devices/[redigido]`: o token do aparelho nunca vai para o log. */
export function urlSemToken(url: string): string {
  return url.replace(/^(\/devices\/)(?!test(?:[?#]|$))[^?#]+/, "$1[redigido]");
}

/** O serializador de pedido padrão do Fastify, com a URL sem token de aparelho. */
const SERIALIZADORES = {
  req(request: FastifyRequest) {
    return {
      method: request.method,
      url: urlSemToken(request.url),
      host: request.host,
      remoteAddress: request.ip,
      remotePort: request.socket?.remotePort,
    };
  },
};

/** Tokens do FCM passam de 100 caracteres (o limite padrão de parâmetro do Fastify). */
const MAX_TAMANHO_DE_PARAMETRO = 4096;

/** Onde escrever o log (testes capturam as linhas). */
export interface DestinoDoLog {
  write(linha: string): void;
}

export interface OpcoesDoApp {
  /** Com destino, loga tudo (nível trace) nele, mesmo em teste. */
  destinoDoLog?: DestinoDoLog;
  /** Sobrepõe a chave do /mcp que vem do env (testes). */
  mcpToken?: string;
  /** Relógio de toda regra com "agora"/"hoje" e da validade dos tokens (testes). */
  relogio?: Relogio;
  /** Sobrepõe `CORS_ORIGINS` (testes). */
  origensCors?: readonly string[];
  /** Sobrepõe `SIGNUP_EMAIL` (testes); `null` = sem restrição. */
  emailDeCadastro?: string | null;
  /** Sobrepõe `TRUST_PROXY_HOPS` (testes). */
  saltosDeProxy?: number;
  /**
   * Quem envia os push (testes: um falso). Ausente: FCM pelo `FCM_SERVICE_ACCOUNT_JSON`;
   * `null` = sem envio.
   */
  remetente?: RemetenteDePush | null;
  /** Sobrepõe `LEMBRETES_ATIVOS` (o relógio de fundo). */
  lembretesAtivos?: boolean;
}

/**
 * CORS mínimo para o app web (prévia do Expo): só as origens da lista, sem cookies (o
 * login vai no header `Authorization`). O app nativo não manda `Origin`. O /mcp tem a
 * própria regra de Origin e fica de fora.
 */
function cors(origens: ReadonlySet<string>) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const origin = request.headers.origin;
    if (!origin || !origens.has(origin) || request.url.startsWith("/mcp")) return;
    reply.header("access-control-allow-origin", origin).header("vary", "Origin");
    if (request.method === "OPTIONS") {
      return reply
        .header("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE")
        .header("access-control-allow-headers", "authorization, content-type")
        .header("access-control-max-age", "600")
        .status(204)
        .send();
    }
  };
}

function opcoesDeLog(destino?: DestinoDoLog) {
  if (destino) return { level: "trace", stream: destino, redact: REDACAO, serializers: SERIALIZADORES };
  if (env.isTest) return false;
  if (env.isProd) return { level: "info", redact: REDACAO, serializers: SERIALIZADORES };
  return {
    level: "debug",
    redact: REDACAO,
    serializers: SERIALIZADORES,
    // "SYS:" = hora local da máquina; sem ele o pino-pretty mostra UTC.
    transport: { target: "pino-pretty", options: { translateTime: "SYS:HH:MM:ss" } },
  };
}

export async function buildApp(opcoes: OpcoesDoApp = {}): Promise<FastifyInstance> {
  // `trustProxy` por contagem de saltos (nunca `true`, que aceitaria o X-Forwarded-For
  // inteiro, forjável): com 1, `request.ip` é o que o proxy do Railway anotou no fim do
  // header. Vai como FUNÇÃO porque o Fastify 5.12 ignora `trustProxy: <número>` (fail
  // closed: não valida o par conectado). Premissa: a API só é alcançável pelo proxy (no
  // Railway, sim); com acesso direto, quem conecta poderia escolher o próprio IP.
  const saltos = opcoes.saltosDeProxy ?? env.TRUST_PROXY_HOPS;
  const app = Fastify({
    logger: opcoesDeLog(opcoes.destinoDoLog),
    routerOptions: { maxParamLength: MAX_TAMANHO_DE_PARAMETRO },
    ...(saltos > 0 ? { trustProxy: (_endereco: string, salto: number) => salto < saltos } : {}),
  });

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
      return reply.status(error.statusCode).headers(error.cabecalhos).send(body);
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

  const relogio: Relogio = opcoes.relogio ?? (() => new Date());
  const conta = env.FCM_SERVICE_ACCOUNT_JSON;
  const remetente =
    opcoes.remetente !== undefined ? opcoes.remetente : conta ? criarRemetenteFcm({ conta }) : null;
  if (!remetente) {
    // Sem valor nenhum no log: só o nome da variável.
    app.log.warn("FCM_SERVICE_ACCOUNT_JSON ausente: lembretes e push de teste não serão enviados");
  }
  app.decorateRequest("contexto", null);
  app.addHook("onRequest", cors(new Set(opcoes.origensCors ?? env.CORS_ORIGINS)));

  await app.register(rotasDoSistema);
  const emailDeCadastro =
    opcoes.emailDeCadastro === undefined ? env.SIGNUP_EMAIL : (opcoes.emailDeCadastro ?? undefined);
  await app.register(rotasPublicasDeConta, { relogio, emailDeCadastro });
  // Produto: tudo atrás do login (access token). /health, /auth/* e /mcp ficam fora.
  await app.register(async (protegido) => {
    protegido.addHook("onRequest", exigirLogin(relogio));
    await protegido.register(rotasDeConta);
    await protegido.register(rotasDeHabitos);
    await protegido.register(rotasDaAgenda);
    await protegido.register(rotasDeDispositivos, { remetente });
  });
  if (opcoes.lembretesAtivos ?? env.LEMBRETES_ATIVOS) ligarRelogioDosLembretes(app, { remetente, relogio });
  // /health fica fora do plugin: público, sem chave nem checagem de Host.
  // TODO(mcp): OAuth. Hoje o /mcp usa uma chave fixa (MCP_TOKEN, obrigatória em produção);
  // trocar por OAuth (refresh longo) que identifique o usuário.
  const hosts = env.MCP_ALLOWED_HOSTS; // ausente = HOSTS_LOCAIS do plugin
  await app.register(rotasDoMcp, {
    hostsPermitidos: hosts,
    origensPermitidas: hosts,
    token: opcoes.mcpToken ?? env.MCP_TOKEN,
    relogio,
    emailDaConta: emailDeCadastro,
  });

  return app;
}
