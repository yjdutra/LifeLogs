import {
  entryResponseSchema,
  habitDetailResponseSchema,
  habitListResponseSchema,
  habitResponseSchema,
  streakCalendarResponseSchema,
} from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/prisma.js";
import { type Cliente, corpo, criarApp, HOJE, INICIO, limparBanco, novoUsuario, Relogio } from "./apoio.js";

/** Hábitos (com versões), registro avulso, calendário do hábito e ofensiva geral. */
const relogio = new Relogio();
let app: FastifyInstance;
let eu: Cliente;

beforeAll(async () => {
  app = await criarApp(relogio);
});

beforeEach(async () => {
  relogio.agora = new Date(INICIO);
  await limparBanco();
  eu = await novoUsuario(app, relogio);
});

afterAll(async () => {
  await limparBanco();
  await app.close();
  await prisma.$disconnect();
});

async function criarHabito(payload: object = { name: "Inglês" }) {
  const res = await eu.post("/habits", payload);
  expect(res.statusCode, res.body).toBe(201);
  return habitResponseSchema.parse(res.json()).habit;
}

describe("criar, listar, editar", () => {
  it("cria com os padrões (todos os dias, meta 4) e a versão inicial vigente desde hoje", async () => {
    const h = await criarHabito({ name: "  Inglês ", color: "roxo" });
    expect(h).toMatchObject({
      name: "Inglês",
      color: "roxo",
      dailyGoal: 4,
      activeWeekdays: [0, 1, 2, 3, 4, 5, 6],
      archived: false,
      createdByAi: false,
      today: { date: HOJE, points: 0, goal: 4, progress: 0, keptToday: false, metGoal: false, restDay: false },
      streak: { days: 0, keptToday: false, atRisk: false },
    });
    expect(h.week.weekStart).toBe("2026-11-30");
    expect(h.week.days.map((d) => d.state)).toEqual([
      "beforeStart",
      "beforeStart",
      "pending",
      "future",
      "future",
      "future",
      "future",
    ]);
    const versoes = await prisma.versaoDoHabito.findMany({ where: { habitoId: h.id } });
    expect(versoes).toHaveLength(1);
    expect(versoes[0]).toMatchObject({ metaDiaria: 4, arquivado: false });
    expect(versoes[0]!.vigenteDesde.toISOString().slice(0, 10)).toBe(HOJE);
  });

  it("lista ativos de hoje antes dos de folga e conta os arquivados", async () => {
    const folga = await criarHabito({ name: "Fim de semana", activeWeekdays: [0, 6] });
    const ativo = await criarHabito({ name: "Leitura" });
    const arquivado = await criarHabito({ name: "Velho" });
    expect((await eu.post(`/habits/${arquivado.id}/archive`)).statusCode).toBe(200);

    const lista = habitListResponseSchema.parse((await eu.get("/habits")).json());
    expect(lista.habits.map((h) => h.name)).toEqual([ativo.name, folga.name]);
    expect(lista.habits[1]!.today.restDay).toBe(true);
    expect(lista.archivedCount).toBe(1);
    expect(corpo(await eu.get("/habits?status=archived")).habits.map((h: { id: string }) => h.id)).toEqual([arquivado.id]);
    expect(corpo(await eu.get("/habits?status=all")).habits).toHaveLength(3);
    expect((await eu.get("/habits?status=x")).statusCode).toBe(422);
  });

  it("editar meta e dias vale de hoje em diante (uma versão por dia); nome muda direto", async () => {
    const h = await criarHabito();
    relogio.avancarDias(2);
    const res = await eu.patch(`/habits/${h.id}`, { name: "Inglês B2", dailyGoal: 6, activeWeekdays: [1, 2, 3, 4, 5] });
    expect(res.statusCode, res.body).toBe(200);
    expect(corpo(res).habit).toMatchObject({ name: "Inglês B2", dailyGoal: 6, activeWeekdays: [1, 2, 3, 4, 5] });
    // Mesma mudança de novo no mesmo dia: continua uma versão por dia.
    await eu.patch(`/habits/${h.id}`, { dailyGoal: 5 });
    const versoes = await prisma.versaoDoHabito.findMany({ where: { habitoId: h.id }, orderBy: { vigenteDesde: "asc" } });
    expect(versoes.map((v) => [v.vigenteDesde.toISOString().slice(0, 10), v.metaDiaria])).toEqual([
      [HOJE, 4],
      ["2026-12-04", 5],
    ]);
  });

  it("valida a entrada (422) e acusa hábito inexistente (404)", async () => {
    const h = await criarHabito();
    for (const [payload, code] of [
      [{ name: "" }, "VALIDATION_ERROR"],
      [{ name: "x", dailyGoal: 0 }, "VALIDATION_ERROR"],
      [{ name: "x", activeWeekdays: [] }, "VALIDATION_ERROR"],
      [{ name: "x", activeWeekdays: [7] }, "VALIDATION_ERROR"],
    ] as const) {
      const res = await eu.post("/habits", payload);
      expect(res.statusCode, JSON.stringify(payload)).toBe(422);
      expect(corpo(res).error.code).toBe(code);
    }
    expect((await eu.patch(`/habits/${h.id}`, {})).statusCode).toBe(422);
    expect((await eu.get("/habits/nao-e-uuid")).statusCode).toBe(422);
    const outro = "00000000-0000-4000-8000-000000000000";
    expect((await eu.get(`/habits/${outro}`)).statusCode).toBe(404);
    expect((await eu.patch(`/habits/${outro}`, { name: "x" })).statusCode).toBe(404);
  });

  it("arquivar e desarquivar no mesmo dia = nunca arquivado; em dias diferentes guarda o período", async () => {
    const h = await criarHabito();
    expect(corpo(await eu.post(`/habits/${h.id}/archive`)).habit.archived).toBe(true);
    expect(corpo(await eu.post(`/habits/${h.id}/unarchive`)).habit.archived).toBe(false);
    expect(await prisma.versaoDoHabito.count({ where: { habitoId: h.id } })).toBe(1);

    // Arquivado de novo hoje (substitui a versão do dia) e desarquivado 3 dias depois.
    await eu.post(`/habits/${h.id}/archive`);
    relogio.avancarDias(3);
    await eu.post(`/habits/${h.id}/unarchive`);
    const versoes = await prisma.versaoDoHabito.findMany({ where: { habitoId: h.id }, orderBy: { vigenteDesde: "asc" } });
    expect(versoes.map((v) => [v.vigenteDesde.toISOString().slice(0, 10), v.arquivado])).toEqual([
      [HOJE, true],
      ["2026-12-05", false],
    ]);
  });
});

describe("registro avulso", () => {
  it("+2 hoje mantém a ofensiva; descrição depois; desfazer zera", async () => {
    const h = await criarHabito();
    const res = await eu.post(`/habits/${h.id}/entries`, { difficulty: "medium" });
    expect(res.statusCode, res.body).toBe(201);
    const { entry, habit } = entryResponseSchema.parse(res.json());
    expect(entry).toMatchObject({ origin: "quick", date: HOJE, points: 2, difficulty: "medium", countsForStreak: true });
    expect(habit.today).toMatchObject({ points: 2, progress: 0.5, keptToday: true, metGoal: false });
    expect(habit.streak).toEqual({ days: 1, keptToday: true, atRisk: false });

    const desc = await eu.patch(`/habits/${h.id}/entries/${entry.id}`, { description: "corri 30 min" });
    expect(corpo(desc).entry.description).toBe("corri 30 min");

    await eu.post(`/habits/${h.id}/entries`, { difficulty: "hard" });
    const meta = corpo(await eu.get(`/habits/${h.id}`)).habit;
    expect(meta.today).toMatchObject({ points: 5, progress: 1, extraPoints: 1, metGoal: true });

    const del = await eu.del(`/habits/${h.id}/entries/${entry.id}`);
    expect(del.statusCode).toBe(200);
    expect(corpo(del).habit.today.points).toBe(3);
    expect(await prisma.registroDePontos.count({ where: { id: entry.id } })).toBe(0);
    expect((await eu.del(`/habits/${h.id}/entries/${entry.id}`)).statusCode).toBe(404);
  });

  it("ontem conta para a ofensiva; antes de ontem só para o histórico; futuro é recusado", async () => {
    const h = await criarHabito();
    const ontem = corpo(await eu.post(`/habits/${h.id}/entries`, { difficulty: "easy", date: "2026-12-01" }));
    expect(ontem.entry.countsForStreak).toBe(true);
    expect(ontem.habit.streak.days).toBe(1);

    const antes = corpo(await eu.post(`/habits/${h.id}/entries`, { difficulty: "easy", date: "2026-11-29" }));
    expect(antes.entry.countsForStreak).toBe(false);
    expect(antes.habit.streak.days).toBe(1);

    const futuro = await eu.post(`/habits/${h.id}/entries`, { difficulty: "easy", date: "2026-12-03" });
    expect(futuro.statusCode).toBe(422);
    expect(corpo(futuro).error).toMatchObject({ code: "RULE_VIOLATION" });
  });

  it("hábito arquivado não recebe pontos", async () => {
    const h = await criarHabito();
    await eu.post(`/habits/${h.id}/archive`);
    const res = await eu.post(`/habits/${h.id}/entries`, { difficulty: "easy" });
    expect(res.statusCode).toBe(422);
    expect(corpo(res).error.message).toMatch(/arquivado/);
  });
});

describe("calendário do hábito e ofensiva geral", () => {
  it("mês com estados, pontos, contadores, recorde, sequência atual e semana", async () => {
    const h = await criarHabito({ name: "Inglês", dailyGoal: 2 });
    // 30/11 e 01/12 (antes de ontem e ontem) e hoje.
    relogio.agora = new Date("2026-11-30T15:00:00.000Z");
    await eu.post(`/habits/${h.id}/entries`, { difficulty: "medium" });
    relogio.agora = new Date(INICIO);
    await eu.post(`/habits/${h.id}/entries`, { difficulty: "easy", date: "2026-12-01" });
    await eu.post(`/habits/${h.id}/entries`, { difficulty: "hard" });

    const res = await eu.get(`/habits/${h.id}/calendar?month=2026-12`);
    expect(res.statusCode, res.body).toBe(200);
    const cal = streakCalendarResponseSchema.parse(res.json());
    expect(cal).toMatchObject({ scope: "habit", habitId: h.id, month: "2026-12", today: HOJE });
    expect(cal.days).toHaveLength(31);
    expect(cal.days.slice(0, 3)).toEqual([
      { date: "2026-12-01", state: "kept", points: 1 },
      { date: "2026-12-02", state: "goalMet", points: 3 },
      { date: "2026-12-03", state: "future", points: 0 },
    ]);
    // Empate com novembro (1 dia de meta em cada) também é recorde.
    expect(cal.counters).toEqual({ daysWithGoal: 1, daysKept: 2, recordDaysWithGoal: true, recordDaysKept: true });
    expect(cal.currentStreak).toEqual({ days: 3, keptToday: true, atRisk: false, start: "2026-11-30", end: HOJE });
    expect(cal.records.longestStreak).toEqual({ days: 3, start: "2026-11-30", end: HOJE });
    expect(cal.records.bestWeek).toMatchObject({ weekStart: "2026-11-30", daysWithGoal: 2 });
    expect(cal.metGoalToday).toBe(true);

    // Novembro: o mês do outro dia de meta.
    const nov = corpo(await eu.get(`/habits/${h.id}/calendar?month=2026-11`));
    expect(nov.counters).toMatchObject({ daysWithGoal: 1, recordDaysWithGoal: true });
    expect((await eu.get(`/habits/${h.id}/calendar?month=2026-13`)).statusCode).toBe(422);
  });

  it("ofensiva geral: 1 item em qualquer hábito ativo mantém; meta só com todos", async () => {
    const a = await criarHabito({ name: "A", dailyGoal: 1 });
    await criarHabito({ name: "B", dailyGoal: 1 });
    await eu.post(`/habits/${a.id}/entries`, { difficulty: "easy" });

    const geral = streakCalendarResponseSchema.parse((await eu.get("/streak")).json());
    expect(geral).toMatchObject({ scope: "general", habitId: null, keptToday: true, metGoalToday: false });
    expect(geral.currentStreak.days).toBe(1);
    expect(geral.days.find((d) => d.date === HOJE)).toEqual({ date: HOJE, state: "kept", points: null });
    expect(geral.week.days[2]).toEqual({ date: HOJE, state: "kept" });
  });
});
