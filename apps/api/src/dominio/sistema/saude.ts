import type { HealthResponse } from "@lifelogs/shared";
import { prisma } from "../../lib/prisma.js";

/** O mínimo do cliente que a verificação usa; permite testar o caso "banco fora". */
type ConsultaCrua = Pick<typeof prisma, "$queryRaw">;

/**
 * Confere se a API alcança o banco. Usada por `GET /health` e, depois, pela
 * ferramenta MCP equivalente. Nunca lança: banco fora vira `degraded`.
 */
export async function verificarSaude(banco: ConsultaCrua = prisma): Promise<HealthResponse> {
  try {
    await banco.$queryRaw`SELECT 1`;
    return { status: "ok", database: "up" };
  } catch {
    return { status: "degraded", database: "down" };
  }
}
