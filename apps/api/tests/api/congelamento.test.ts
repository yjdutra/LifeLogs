import { streakCalendarResponseSchema } from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/prisma.js";
import { type Cliente, corpo, criarApp, HOJE, limparBanco, novoUsuario, Relogio } from "./apoio.js";

/**
 * Congelamento de ponta a ponta, com o relógio andando (decisões de 2026-12-02):
 * - registro de hoje/ontem conta para a ofensiva; de antes de ontem, só para o histórico;
 * - quando o dia fica mais antigo que ontem, desfazer/registrar de novo corrige o
 *   histórico de pontos mas não muda a ofensiva, a meta nem os recordes daquele dia.
 */
const relogio = new Relogio(); // quarta, 02/12, 12:00 em São Paulo
let app: FastifyInstance;
let eu: Cliente;
let habitoId: string;
let itemId: string;

const registro = (dia: string) => `/items/${itemId}/occurrences/${dia}/record`;
const calendario = async () =>
  streakCalendarResponseSchema.parse((await eu.get(`/habits/${habitoId}/calendar?month=2026-12`)).json());
const dia = async (data: string) => (await calendario()).days.find((d) => d.date === data)!;

beforeAll(async () => {
  app = await criarApp(relogio);
  await limparBanco();
  eu = await novoUsuario(app, relogio);
  habitoId = corpo(await eu.post("/habits", { name: "Inglês", dailyGoal: 2 })).habit.id;
  itemId = corpo(
    await eu.post("/items", {
      type: "activity",
      title: "Duolingo",
      date: "2026-11-25",
      recurrence: { frequency: "daily" },
      links: [{ habitId: habitoId, difficulty: "medium" }],
    }),
  ).item.id;
});

afterAll(async () => {
  await limparBanco();
  await app.close();
  await prisma.$disconnect();
});

describe("congelamento da ofensiva", () => {
  it("antes de ontem só entra no histórico; ontem e hoje contam", async () => {
    const antes = corpo(await eu.put(registro("2026-11-30"), { status: "done" }));
    expect(antes.habits[0].streak.days).toBe(0);
    const pontos = await prisma.registroDePontos.findFirstOrThrow({ where: { habitoId } });
    expect(pontos.contaParaOfensiva).toBe(false);

    const ontem = corpo(await eu.put(registro("2026-12-01"), { status: "done" }));
    expect(ontem.habits[0].streak).toEqual({ days: 1, keptToday: false, atRisk: true });
    const hoje = corpo(await eu.put(registro(HOJE), { status: "done" }));
    expect(hoje.habits[0].streak).toEqual({ days: 2, keptToday: true, atRisk: false });

    const nov = corpo(await eu.get(`/habits/${habitoId}/calendar?month=2026-11`));
    expect(nov.days.find((d: { date: string }) => d.date === "2026-11-30")).toEqual({
      date: "2026-11-30",
      state: "beforeStart",
      points: 2,
    });
  });

  it("dois dias depois, desfazer o dia 01 tira os pontos do histórico, mas o dia continua com meta", async () => {
    relogio.avancarDias(2); // sexta, 04/12: o dia 01 e o dia 02 congelaram
    const antes = await calendario();
    expect(antes.records.longestStreak).toEqual({ days: 2, start: "2026-12-01", end: HOJE });
    expect(await dia("2026-12-01")).toEqual({ date: "2026-12-01", state: "goalMet", points: 2 });

    const res = await eu.del(registro("2026-12-01"));
    expect(res.statusCode, res.body).toBe(200);
    expect(corpo(res).occurrence).toMatchObject({ status: "missed", recorded: false });

    expect(await dia("2026-12-01")).toEqual({ date: "2026-12-01", state: "goalMet", points: 0 });
    expect((await calendario()).records.longestStreak).toEqual({ days: 2, start: "2026-12-01", end: HOJE });
    const linha = await prisma.registroDePontos.findFirstOrThrow({
      where: { habitoId, data: new Date("2026-12-01T00:00:00Z") },
    });
    expect(linha).toMatchObject({ registroDeOcorrenciaId: null, contaParaOfensiva: true });
    expect(linha.desfeitoEm).not.toBeNull();
  });

  it("registrar de novo o dia congelado corrige o histórico sem dobrar a ofensiva", async () => {
    const res = corpo(await eu.put(registro("2026-12-01"), { status: "done" }));
    expect(res.occurrence.status).toBe("done");
    expect(await dia("2026-12-01")).toEqual({ date: "2026-12-01", state: "goalMet", points: 2 });
    const linhas = await prisma.registroDePontos.findMany({
      where: { habitoId, data: new Date("2026-12-01T00:00:00Z") },
      orderBy: { criadoEm: "asc" },
    });
    expect(linhas.map((l) => [l.contaParaOfensiva, l.desfeitoEm !== null])).toEqual([
      [true, true],
      [false, false],
    ]);
  });

  it("desfazer o que nunca contou apaga a linha; só ontem recupera a ofensiva", async () => {
    await eu.del(registro("2026-11-30"));
    expect(await prisma.registroDePontos.count({ where: { habitoId, data: new Date("2026-11-30T00:00:00Z") } })).toBe(0);

    // O dia 03 (ontem) ficou sem nada: a ofensiva quebrou...
    expect((await calendario()).currentStreak.days).toBe(0);
    // ...e concluir ontem recupera (01 e 02 seguem mantidos, congelados).
    const r = corpo(await eu.put(registro("2026-12-03"), { status: "done" }));
    expect(r.habits[0].streak).toEqual({ days: 3, keptToday: false, atRisk: true });
    const cal = await calendario();
    expect(cal.currentStreak).toMatchObject({ days: 3, start: "2026-12-01", end: "2026-12-03" });
    expect(cal.records.longestStreak).toEqual({ days: 3, start: "2026-12-01", end: "2026-12-03" });
  });

  it("mover para o futuro uma ocorrência registrada é recusado; desfazer hoje apaga de vez", async () => {
    const mover = await eu.patch(`/items/${itemId}`, { scope: "this", occurrenceDate: "2026-12-03", date: "2026-12-06" });
    expect(mover.statusCode).toBe(422);

    await eu.put(registro("2026-12-04"), { status: "done" });
    await eu.del(registro("2026-12-04"));
    expect(await prisma.registroDePontos.count({ where: { habitoId, data: new Date("2026-12-04T00:00:00Z") } })).toBe(0);
  });
});
