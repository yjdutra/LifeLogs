import { healthResponseSchema } from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { verificarSaude } from "../src/dominio/sistema/index.js";
import { prisma } from "../src/lib/prisma.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe("GET /health", () => {
  it("responde 200 com o banco no ar", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });

    expect(res.statusCode).toBe(200);
    const corpo = healthResponseSchema.parse(res.json());
    expect(corpo).toEqual({ status: "ok", database: "up" });
  });

  it("rota desconhecida devolve 404 no formato de erro", async () => {
    const res = await app.inject({ method: "GET", url: "/nao-existe" });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: { code: "NOT_FOUND", message: "Rota não encontrada" } });
  });
});

describe("verificarSaude", () => {
  it("devolve degraded, sem lançar, quando o banco não responde", async () => {
    const bancoFora = {
      $queryRaw: () => Promise.reject(new Error("conexão recusada")),
    } as unknown as Parameters<typeof verificarSaude>[0];

    await expect(verificarSaude(bancoFora)).resolves.toEqual({
      status: "degraded",
      database: "down",
    });
  });
});
