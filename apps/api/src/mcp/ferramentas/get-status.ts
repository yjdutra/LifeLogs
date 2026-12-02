import { type HealthResponse, healthResponseSchema } from "@lifelogs/shared";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { verificarSaude } from "../../dominio/sistema/index.js";
import { validarSaida } from "../../lib/saida.js";

/** Texto da resposta. Só formata o contrato; a regra (o que é "ok") é do domínio. */
export function textoDoStatus(saude: HealthResponse): string {
  return `LifeLogs ${saude.status} · banco ${saude.database}`;
}

/** Espelho de `GET /health` para agentes: mesma função de domínio, mesmo contrato. */
export function registrarGetStatus(servidor: McpServer): void {
  servidor.registerTool(
    "get_status",
    {
      title: "Status do LifeLogs",
      description:
        "Diz se o LifeLogs está no ar e alcança o banco. Sem entrada. " +
        'Responde "LifeLogs ok · banco up" ou "LifeLogs degraded · banco down".',
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      const saude = validarSaida(healthResponseSchema, await verificarSaude());
      return { content: [{ type: "text", text: textoDoStatus(saude) }] };
    },
  );
}
