/**
 * Códigos de erro estáveis: o cliente decide pelo `code`, nunca pela mensagem.
 * Quando o app e o MCP precisarem deles, sobem para `@lifelogs/shared`.
 */
export const CODIGOS_DE_ERRO = ["VALIDATION_ERROR", "NOT_FOUND", "INTERNAL_ERROR"] as const;

export type CodigoDeErro = (typeof CODIGOS_DE_ERRO)[number];

export interface CorpoDeErro {
  error: {
    code: CodigoDeErro;
    message: string;
    issues?: { path: string; message: string }[];
  };
}

/** Erro esperado, lançado pelo domínio. Qualquer outra exceção vira 500 genérico. */
export class ErroDeDominio extends Error {
  readonly statusCode: number;
  readonly code: CodigoDeErro;

  constructor(statusCode: number, code: CodigoDeErro, message: string) {
    super(message);
    this.name = "ErroDeDominio";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const naoEncontrado = (message = "Não encontrado") =>
  new ErroDeDominio(404, "NOT_FOUND", message);

/** Pedido bem formado que fere uma regra do domínio: 422 com `VALIDATION_ERROR`. */
export const regraViolada =(message: string) =>
  new ErroDeDominio(422, "VALIDATION_ERROR", message);
