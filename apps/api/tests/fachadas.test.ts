import { type HealthResponse, healthResponseSchema } from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { textoDoStatus } from "../src/mcp/ferramentas/get-status.js";

/**
 * "Uma regra, dois clientes": `GET /health` e a ferramenta MCP `get_status` são
 * fachadas da mesma `verificarSaude()`. Com o banco no ar ou fora, as duas têm
 * de contar a mesma história.
 */
let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

async function chamarGetStatus(): Promise<{ statusHttp: number; texto: string }> {
  const res = await app.inject({
    method: "POST",
    url: "/mcp",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    payload: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "get_status", arguments: {} },
    },
  });
  const corpo = res.json() as { result?: { content?: { type: string; text: string }[] } };
  return { statusHttp: res.statusCode, texto: corpo.result?.content?.[0]?.text ?? "" };
}

describe.each([
  ["no ar", false, 200, { status: "ok", database: "up" }],
  ["fora", true, 503, { status: "degraded", database: "down" }],
] as const)("banco %s", (_nome, bancoFora, statusEsperado, saudeEsperada) => {
  it("REST e MCP concordam", async () => {
    if (bancoFora) {
      vi.spyOn(prisma, "$queryRaw").mockRejectedValue(new Error("conexão recusada"));
    }

    const rest = await app.inject({ method: "GET", url: "/health" });
    const mcp = await chamarGetStatus();

    expect(rest.statusCode).toBe(statusEsperado);
    const saude: HealthResponse = healthResponseSchema.parse(rest.json());
    expect(saude).toEqual(saudeEsperada);

    // O MCP não falha com o banco fora: responde 200 e descreve o estado.
    expect(mcp.statusHttp).toBe(200);
    expect(mcp.texto).toBe(textoDoStatus(saude));
  });
});
