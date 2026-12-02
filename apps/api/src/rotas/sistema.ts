import { healthResponseSchema } from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import { verificarSaude } from "../dominio/sistema/index.js";
import { validarSaida } from "../lib/saida.js";

/**
 * Rotas só validam, chamam o domínio e devolvem. Nada de prisma aqui.
 * Entrada: `schema.parse(request.x)` (ZodError vira 422). Saída: `validarSaida` (vira 500).
 */
export async function rotasDoSistema(app: FastifyInstance): Promise<void> {
  /** Healthcheck do deploy e diagnóstico: 200 com o banco no ar, 503 sem ele. */
  app.get("/health", async (_request, reply) => {
    const saude = validarSaida(healthResponseSchema, await verificarSaude());
    return reply.status(saude.status === "ok" ? 200 : 503).send(saude);
  });
}
