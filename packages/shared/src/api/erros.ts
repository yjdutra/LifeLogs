import { z } from "zod";

/**
 * Códigos de erro estáveis: o cliente decide pelo `code`, nunca pela mensagem.
 * - `VALIDATION_ERROR` (422/400): entrada fora do contrato; vem com `issues`.
 * - `RULE_VIOLATION` (422): pedido bem formado que fere uma regra do domínio; a
 *   `message` é para mostrar ao usuário.
 * - `INVALID_CREDENTIALS` (401): e-mail ou senha incorretos (só no login).
 * - `UNAUTHORIZED` (401): sem token, token inválido/expirado ou sessão encerrada.
 * - `FORBIDDEN` (403): ex.: cadastro quando a conta já existe.
 * - `TOO_MANY_REQUESTS` (429): limite de tentativas; header `Retry-After` em segundos.
 */
export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "RULE_VIOLATION",
  "NOT_FOUND",
  "INVALID_CREDENTIALS",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "CONFLICT",
  "TOO_MANY_REQUESTS",
  "INTERNAL_ERROR",
] as const;

export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/** Corpo de todo erro REST. */
export const errorResponseSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
