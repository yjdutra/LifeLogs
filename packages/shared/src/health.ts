import { z } from "zod";

/** Resposta de `GET /health` e, depois, da ferramenta MCP equivalente. */
export const healthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  database: z.enum(["up", "down"]),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
