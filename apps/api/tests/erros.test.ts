import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { buildApp } from "../src/app.js";
import { ErroDeDominio, naoEncontrado } from "../src/lib/erros.js";
import { prisma } from "../src/lib/prisma.js";
import { validarSaida } from "../src/lib/saida.js";

/**
 * Contrato de erro do REST (`CorpoDeErro`): o app e os widgets decidem pelo `code`.
 * Ainda não há rota de negócio, então rotas de teste exercitam cada ramo do handler.
 */
let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
  app.post("/_teste/zod", async (request) => {
    z.object({ title: z.string().min(1) }).parse(request.body);
    return { ok: true };
  });
  app.get("/_teste/dominio", async () => {
    throw naoEncontrado("Card não encontrado");
  });
  app.get("/_teste/dominio-409", async () => {
    throw new ErroDeDominio(409, "VALIDATION_ERROR", "Conflito");
  });
  app.get("/_teste/inesperado", async () => {
    throw new Error("detalhe interno: senha=123");
  });
  app.get("/_teste/saida-invalida", async () => {
    // Domínio devolveu algo fora do contrato: a culpa é do servidor, não do cliente.
    return validarSaida(z.object({ status: z.enum(["ok"]) }), { status: "senha=123" });
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe("handler de erro do REST", () => {
  it("ZodError vira 422 VALIDATION_ERROR com issues por caminho", async () => {
    const res = await app.inject({ method: "POST", url: "/_teste/zod", payload: { title: "" } });

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR", issues: [{ path: "title" }] },
    });
  });

  it("ErroDeDominio usa o status e o code do próprio erro", async () => {
    const res = await app.inject({ method: "GET", url: "/_teste/dominio" });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: { code: "NOT_FOUND", message: "Card não encontrado" } });

    const conflito = await app.inject({ method: "GET", url: "/_teste/dominio-409" });
    expect(conflito.statusCode).toBe(409);
  });

  it("JSON malformado numa rota REST vira 400 no formato REST, não JSON-RPC", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/_teste/zod",
      headers: { "content-type": "application/json" },
      payload: "{quebrado",
    });

    expect(res.statusCode).toBe(400);
    const corpo = res.json() as Record<string, unknown>;
    expect(corpo).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    expect(corpo).not.toHaveProperty("jsonrpc");
  });

  it("erro inesperado vira 500 genérico, sem vazar a mensagem", async () => {
    const res = await app.inject({ method: "GET", url: "/_teste/inesperado" });

    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: { code: "INTERNAL_ERROR", message: "Erro interno" } });
    expect(res.body).not.toContain("senha");
  });

  it("saída do domínio fora do contrato vira 500, não 422 de cliente", async () => {
    const res = await app.inject({ method: "GET", url: "/_teste/saida-invalida" });

    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: { code: "INTERNAL_ERROR", message: "Erro interno" } });
    expect(res.body).not.toContain("senha");
  });
});
