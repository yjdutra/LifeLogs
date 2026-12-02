import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/prisma.js";
import { type Cliente, corpo, criarApp, HOJE, limparBanco, novoUsuario, Relogio } from "./apoio.js";

/**
 * Dois usuários criados direto no banco: nada de um aparece para o outro, e nenhuma
 * rota deixa um mexer no dado do outro (sempre 404, sem vazar que existe).
 */
const relogio = new Relogio();
let app: FastifyInstance;
let a: Cliente;
let b: Cliente;
let habitoDeA: string;
let itemDeA: string;
let entradaDeA: string;

beforeAll(async () => {
  app = await criarApp(relogio);
  await limparBanco();
  a = await novoUsuario(app, relogio);
  b = await novoUsuario(app, relogio, { fuso: "Asia/Tokyo" });

  habitoDeA = corpo(await a.post("/habits", { name: "Segredo de A" })).habit.id;
  itemDeA = corpo(
    await a.post("/items", {
      type: "activity",
      title: "Item de A",
      date: HOJE,
      recurrence: { frequency: "daily" },
      links: [{ habitId: habitoDeA, difficulty: "easy" }],
    }),
  ).item.id;
  await a.put(`/items/${itemDeA}/occurrences/${HOJE}/record`, { status: "done" });
  entradaDeA = corpo(await a.post(`/habits/${habitoDeA}/entries`, { difficulty: "hard" })).entry.id;
});

afterAll(async () => {
  await limparBanco();
  await app.close();
  await prisma.$disconnect();
});

describe("isolamento por usuário", () => {
  it("as listas de B não mostram nada de A", async () => {
    expect(corpo(await b.get("/habits?status=all"))).toEqual({ habits: [], archivedCount: 0 });
    const hoje = corpo(await b.get("/today"));
    expect(hoje.items).toEqual([]);
    expect(hoje.habits).toEqual([]);
    expect(hoje.timezone).toBe("Asia/Tokyo");
    expect(corpo(await b.get(`/agenda/day?date=${HOJE}`)).items).toEqual([]);
    expect(corpo(await b.get("/agenda/month?month=2026-12")).days.every((d: { count: number }) => d.count === 0)).toBe(true);
    expect(corpo(await b.get("/streak")).currentStreak.days).toBe(0);
    expect(corpo(await b.get("/me")).id).toBe(b.id);
  });

  it.each([
    ["GET", () => `/habits/${habitoDeA}`, undefined],
    ["PATCH", () => `/habits/${habitoDeA}`, { name: "roubado" }],
    ["POST", () => `/habits/${habitoDeA}/archive`, undefined],
    ["GET", () => `/habits/${habitoDeA}/calendar`, undefined],
    ["POST", () => `/habits/${habitoDeA}/entries`, { difficulty: "easy" }],
    ["PATCH", () => `/habits/${habitoDeA}/entries/${entradaDeA}`, { description: "x" }],
    ["DELETE", () => `/habits/${habitoDeA}/entries/${entradaDeA}`, undefined],
    ["GET", () => `/items/${itemDeA}`, undefined],
    ["PATCH", () => `/items/${itemDeA}`, { title: "roubado" }],
    ["DELETE", () => `/items/${itemDeA}?scope=all`, undefined],
    ["POST", () => `/items/${itemDeA}/convert`, { to: "event" }],
    ["PUT", () => `/items/${itemDeA}/links/${habitoDeA}`, { difficulty: "hard" }],
    ["DELETE", () => `/items/${itemDeA}/links/${habitoDeA}`, undefined],
    ["PUT", () => `/items/${itemDeA}/occurrences/${HOJE}/record`, { status: "done" }],
    ["DELETE", () => `/items/${itemDeA}/occurrences/${HOJE}/record`, undefined],
  ] as const)("%s %s de A é 404 para B", async (method, url, payload) => {
    const res = await b.pedir({ method, url: url(), ...(payload ? { payload } : {}) });
    expect(res.statusCode, res.body).toBe(404);
    expect(corpo(res).error.code).toBe("NOT_FOUND");
  });

  it("B não liga o próprio item a um hábito de A", async () => {
    const res = await b.post("/items", {
      type: "activity",
      title: "Item de B",
      date: HOJE,
      links: [{ habitId: habitoDeA, difficulty: "easy" }],
    });
    expect(res.statusCode).toBe(404);
    const meu = corpo(await b.post("/items", { type: "activity", title: "Item de B", date: HOJE })).item.id;
    expect((await b.put(`/items/${meu}/links/${habitoDeA}`, { difficulty: "easy" })).statusCode).toBe(404);
  });

  it("depois de tudo, o dado de A está intacto", async () => {
    const habito = corpo(await a.get(`/habits/${habitoDeA}`));
    expect(habito.habit).toMatchObject({ name: "Segredo de A", archived: false, today: { points: 4 } });
    expect(habito.links).toHaveLength(1);
    const item = corpo(await a.get(`/items/${itemDeA}`)).item;
    expect(item).toMatchObject({ title: "Item de A", type: "activity" });
    expect(corpo(await a.get(`/agenda/day?date=${HOJE}`)).items[0].status).toBe("done");
  });
});
