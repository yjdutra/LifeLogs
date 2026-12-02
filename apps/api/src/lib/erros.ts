import { ERROR_CODES, type ErrorCode, type ErrorResponse } from "@lifelogs/shared";

/**
 * Códigos de erro estáveis: o cliente decide pelo `code`, nunca pela mensagem.
 * A lista mora em `@lifelogs/shared` (app e MCP usam a mesma).
 */
export const CODIGOS_DE_ERRO = ERROR_CODES;

export type CodigoDeErro = ErrorCode;

export type CorpoDeErro = ErrorResponse;

/** Erro esperado, lançado pelo domínio. Qualquer outra exceção vira 500 genérico. */
export class ErroDeDominio extends Error {
  readonly statusCode: number;
  readonly code: CodigoDeErro;
  /** Headers da resposta (ex.: `Retry-After`, `WWW-Authenticate`). */
  readonly cabecalhos: Readonly<Record<string, string>>;

  constructor(
    statusCode: number,
    code: CodigoDeErro,
    message: string,
    cabecalhos: Record<string, string> = {},
  ) {
    super(message);
    this.name = "ErroDeDominio";
    this.statusCode = statusCode;
    this.code = code;
    this.cabecalhos = cabecalhos;
  }
}

export const naoEncontrado = (message = "Não encontrado") =>
  new ErroDeDominio(404, "NOT_FOUND", message);

/** Pedido bem formado que fere uma regra do domínio: 422 com `RULE_VIOLATION`. */
export const regraViolada = (message: string) =>
  new ErroDeDominio(422, "RULE_VIOLATION", message);

/** Sem login válido: 401 com `WWW-Authenticate: Bearer`. */
export const naoAutorizado = (message = "Entre para continuar.") =>
  new ErroDeDominio(401, "UNAUTHORIZED", message, { "www-authenticate": "Bearer" });

export const proibido = (message: string) => new ErroDeDominio(403, "FORBIDDEN", message);

export const conflito = (message: string) => new ErroDeDominio(409, "CONFLICT", message);
