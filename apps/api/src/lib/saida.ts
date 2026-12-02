import type { z } from "zod";

/**
 * A saída do domínio não bateu com o contrato de resposta. É bug do servidor, não
 * erro do cliente: o handler devolve 500. De propósito NÃO é um `ZodError`, que o
 * handler reserva para dados de entrada inválidos (422).
 */
export class ErroDeSaida extends Error {
  constructor(cause: z.ZodError) {
    super("Saída do domínio fora do contrato de resposta", { cause });
    this.name = "ErroDeSaida";
  }
}

/** Valida o que vai para o cliente. Use em rotas (e no MCP) no lugar de `schema.parse(saida)`. */
export function validarSaida<S extends z.ZodTypeAny>(schema: S, valor: unknown): z.output<S> {
  const resultado = schema.safeParse(valor);
  if (!resultado.success) throw new ErroDeSaida(resultado.error);
  return resultado.data;
}
