import {
  agendaMonthResponseSchema,
  dayResponseSchema,
  itemResponseSchema,
  recordResponseSchema,
  todayResponseSchema,
} from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/prisma.js";
import { type Cliente, corpo, criarApp, HOJE, INICIO, limparBanco, novoUsuario, Relogio } from "./apoio.js";

/** Agenda pela API: itens, Hoje, dia, mês, registros, converter e vínculos. */
const relogio = new Relogio();
let app: FastifyInstance;
let eu: Cliente;
let habitoId: string;

beforeAll(async () => {
  app = await criarApp(relogio);
});

beforeEach(async () => {
  relogio.agora = new Date(INICIO);
  await limparBanco();
  eu = await novoUsuario(app, relogio);
  habitoId = corpo(await eu.post("/habits", { name: "Inglês" })).habit.id;
});

afterAll(async () => {
  await limparBanco();
  await app.close();
  await prisma.$disconnect();
});

async function criarItem(payload: object) {
  const res = await eu.post("/items", payload);
  expect(res.statusCode, res.body).toBe(201);
  return itemResponseSchema.parse(res.json()).item;
}

const diaria = (extra: object = {}) =>
  criarItem({
    type: "activity",
    title: "Duolingo",
    date: HOJE,
    recurrence: { frequency: "daily" },
    links: [{ habitId: habitoId, difficulty: "medium" }],
    ...extra,
  });

describe("criar e ler itens", () => {
  it("atividade diária vinculada: item, ocorrência de hoje e GET /items/:id", async () => {
    const item = await diaria();
    expect(item).toMatchObject({
      type: "activity",
      title: "Duolingo",
      date: HOJE,
      startTime: null,
      durationMinutes: null,
      recurrence: { frequency: "daily", interval: 1, end: { type: "never" } },
      links: [{ habitId: habitoId, habitName: "Inglês", difficulty: "medium", points: 2, habitArchived: false }],
      createdByAi: false,
    });
    expect(corpo(await eu.get(`/items/${item.id}`)).item.id).toBe(item.id);

    const hoje = todayResponseSchema.parse((await eu.get("/today")).json());
    expect(hoje.items).toHaveLength(1);
    expect(hoje.items[0]).toMatchObject({
      key: `${item.id}:${HOJE}`,
      itemId: item.id,
      originalDate: HOJE,
      status: "pending",
      recorded: false,
      recurring: true,
    });
  });

  it("evento com hora ganha 60 min; série semanal começa na primeira data da regra", async () => {
    const evento = await criarItem({ type: "event", title: "Aula", date: HOJE, startTime: "19:30" });
    expect(evento).toMatchObject({ startTime: "19:30", durationMinutes: 60, durationDays: 1 });

    // Hoje é quarta: "toda sexta" começa em 04/12.
    const sexta = await criarItem({
      type: "event",
      title: "Futebol",
      date: HOJE,
      startTime: "20:00",
      durationMinutes: 90,
      recurrence: { frequency: "weekly", weekdays: [5], end: { type: "count", count: 3 } },
    });
    expect(sexta.date).toBe("2026-12-04");
    const dia = dayResponseSchema.parse((await eu.get("/agenda/day?date=2026-12-04")).json());
    expect(dia.items[0]).toMatchObject({ title: "Futebol", startTime: "20:00", endTime: "21:30" });
    expect(dia.items[0]!.startsAt).toBe("2026-12-04T23:00:00.000Z");
  });

  it("recusa entrada inválida e regra que não gera data", async () => {
    const casos: [object, string][] = [
      [{ type: "activity", title: "", date: HOJE }, "VALIDATION_ERROR"],
      [{ type: "activity", title: "x", date: "2026-02-30" }, "VALIDATION_ERROR"],
      [{ type: "activity", title: "x", date: HOJE, startTime: "25:00" }, "VALIDATION_ERROR"],
      [{ type: "activity", title: "x", date: HOJE, recurrence: { frequency: "weekly", weekdays: [] } }, "VALIDATION_ERROR"],
      [{ type: "event", title: "x", date: HOJE, startTime: "10:00", durationMinutes: 50_000 }, "RULE_VIOLATION"],
      [
        {
          type: "activity",
          title: "x",
          date: HOJE,
          recurrence: { frequency: "daily", end: { type: "until", date: "2026-11-01" } },
        },
        "RULE_VIOLATION",
      ],
      [{ type: "activity", title: "x", date: HOJE, links: [{ habitId: habitoId, difficulty: "easy" }, { habitId: habitoId, difficulty: "hard" }] }, "RULE_VIOLATION"],
    ];
    for (const [payload, code] of casos) {
      const res = await eu.post("/items", payload);
      expect(res.statusCode, JSON.stringify(payload)).toBe(422);
      expect(corpo(res).error.code, JSON.stringify(payload)).toBe(code);
    }
    const semHabito = await eu.post("/items", {
      type: "activity",
      title: "x",
      date: HOJE,
      links: [{ habitId: "00000000-0000-4000-8000-000000000000", difficulty: "easy" }],
    });
    expect(semHabito.statusCode).toBe(404);
    expect(await prisma.itemDeAgenda.count({ where: { usuarioId: eu.id } })).toBe(0);
  });

  it("vínculo com hábito arquivado é recusado", async () => {
    await eu.post(`/habits/${habitoId}/archive`);
    const res = await eu.post("/items", {
      type: "activity",
      title: "x",
      date: HOJE,
      links: [{ habitId: habitoId, difficulty: "easy" }],
    });
    expect(res.statusCode).toBe(422);
  });
});

describe("registros", () => {
  it("concluir hoje dá pontos e ofensiva; desfazer tira; repetir é idempotente", async () => {
    const item = await diaria();
    const url = `/items/${item.id}/occurrences/${HOJE}/record`;
    const res = await eu.put(url, { status: "done" });
    expect(res.statusCode, res.body).toBe(200);
    const r = recordResponseSchema.parse(res.json());
    expect(r.occurrence).toMatchObject({ status: "done", recorded: true });
    expect(r.habits).toHaveLength(1);
    expect(r.habits[0]).toMatchObject({ id: habitoId, today: { points: 2, keptToday: true }, streak: { days: 1 } });
    expect((await eu.put(url, { status: "done" })).statusCode).toBe(200);
    expect(await prisma.registroDePontos.count({ where: { usuarioId: eu.id } })).toBe(1);

    const hoje = corpo(await eu.get("/today"));
    expect(hoje.summary).toMatchObject({ activeHabits: 1, habitsKept: 1, habitsMetGoal: 0, progress: 0.5 });
    expect(hoje.summary.streak).toEqual({ days: 1, keptToday: true, atRisk: false });

    const desfeito = recordResponseSchema.parse((await eu.del(url)).json());
    expect(desfeito.occurrence).toMatchObject({ status: "pending", recorded: false });
    expect(desfeito.habits[0]!.today.points).toBe(0);
    expect(await prisma.registroDePontos.count({ where: { usuarioId: eu.id } })).toBe(0);
    expect((await eu.del(url)).statusCode).toBe(200);
  });

  it("evento: fui pontua, trocar para não fui tira os pontos", async () => {
    const evento = await criarItem({
      type: "event",
      title: "Aula",
      date: HOJE,
      startTime: "08:00",
      links: [{ habitId: habitoId, difficulty: "hard" }],
    });
    const url = `/items/${evento.id}/occurrences/${HOJE}/record`;
    expect(corpo(await eu.put(url, { status: "went" })).habits[0].today.points).toBe(3);
    const naoFui = corpo(await eu.put(url, { status: "missed" }));
    expect(naoFui.occurrence.status).toBe("missed");
    expect(naoFui.habits[0].today.points).toBe(0);
  });

  it("recusa tipo errado, dia futuro e ocorrência que não existe", async () => {
    const item = await diaria();
    const amanha = await eu.put(`/items/${item.id}/occurrences/2026-12-03/record`, { status: "done" });
    expect(amanha.statusCode).toBe(422);
    expect(corpo(amanha).error).toMatchObject({ code: "RULE_VIOLATION", message: expect.stringMatching(/futuro/) });

    const tipo = await eu.put(`/items/${item.id}/occurrences/${HOJE}/record`, { status: "went" });
    expect(tipo.statusCode).toBe(422);
    expect(corpo(tipo).error.message).toMatch(/Atividade se conclui/);

    expect((await eu.put(`/items/${item.id}/occurrences/2026-11-01/record`, { status: "done" })).statusCode).toBe(404);
    expect((await eu.put(`/items/${item.id}/occurrences/${HOJE}/record`, { status: "feito" })).statusCode).toBe(422);
  });

  it("ontem pendente aparece em Hoje e no mês com o pior status", async () => {
    const atividade = await criarItem({ type: "activity", title: "Ler", date: "2026-12-01" });
    await criarItem({ type: "event", title: "Médico", date: "2026-12-01", startTime: "10:00" });
    const feito = await criarItem({ type: "activity", title: "Feito", date: "2026-11-30" });
    await eu.put(`/items/${feito.id}/occurrences/2026-11-30/record`, { status: "done" });
    await criarItem({ type: "activity", title: "Depois", date: "2026-12-10" });

    const hoje = corpo(await eu.get("/today"));
    expect(hoje.summary.yesterday).toEqual({ date: "2026-12-01", pendingCheckIns: 1, missed: 1 });

    const dia = corpo(await eu.get("/agenda/day?date=2026-12-01"));
    expect(dia.items.map((i: { title: string; status: string }) => [i.title, i.status])).toEqual([
      ["Ler", "missed"],
      ["Médico", "noRecord"],
    ]);

    const mes = agendaMonthResponseSchema.parse((await eu.get("/agenda/month?month=2026-12")).json());
    const marcador = (d: string) => mes.days.find((x) => x.date === d);
    expect(marcador("2026-12-01")).toEqual({ date: "2026-12-01", marker: "missed", count: 2 });
    expect(marcador("2026-12-02")).toEqual({ date: "2026-12-02", marker: "none", count: 0 });
    expect(marcador("2026-12-10")).toEqual({ date: "2026-12-10", marker: "hasItems", count: 1 });
    const nov = corpo(await eu.get("/agenda/month?month=2026-11"));
    expect(nov.days.find((x: { date: string }) => x.date === "2026-11-30").marker).toBe("done");

    // Concluir ontem (recupera): o marcador melhora para "sem registro".
    await eu.put(`/items/${atividade.id}/occurrences/2026-12-01/record`, { status: "done" });
    const depois = corpo(await eu.get("/agenda/month"));
    expect(depois.month).toBe("2026-12");
    expect(depois.days[0].marker).toBe("noRecord");
  });
});

describe("editar, excluir, converter e vínculos", () => {
  it("item único: muda data e hora; registro de hoje não vai para o futuro", async () => {
    const item = await criarItem({ type: "activity", title: "Ler", date: HOJE });
    const res = await eu.patch(`/items/${item.id}`, { startTime: "07:00", title: "Ler 20 páginas" });
    expect(res.statusCode, res.body).toBe(200);
    expect(corpo(res)).toMatchObject({ changed: true, item: { startTime: "07:00", title: "Ler 20 páginas" } });

    await eu.put(`/items/${item.id}/occurrences/${HOJE}/record`, { status: "done" });
    const futuro = await eu.patch(`/items/${item.id}`, { date: "2026-12-05" });
    expect(futuro.statusCode).toBe(422);
    expect(corpo(futuro).error.message).toMatch(/Desfaça o registro/);
    expect(corpo(await eu.patch(`/items/${item.id}`, { title: "Ler 20 páginas" })).changed).toBe(false);
  });

  it("excluir item único concluído: o item sai, os pontos ficam no histórico", async () => {
    const item = await criarItem({ type: "activity", title: "Ler", date: HOJE, links: [{ habitId: habitoId, difficulty: "easy" }] });
    await eu.put(`/items/${item.id}/occurrences/${HOJE}/record`, { status: "done" });
    const res = await eu.del(`/items/${item.id}`);
    expect(corpo(res)).toEqual({ itemId: item.id, itemDeleted: true });
    expect((await eu.get(`/items/${item.id}`)).statusCode).toBe(404);
    const pontos = await prisma.registroDePontos.findMany({ where: { usuarioId: eu.id } });
    expect(pontos).toHaveLength(1);
    expect(pontos[0]).toMatchObject({ registroDeOcorrenciaId: null, desfeitoEm: null });
  });

  it("converter atividade → evento leva a conclusão para 'fui' com os mesmos pontos", async () => {
    const item = await criarItem({
      type: "activity",
      title: "Correr",
      date: HOJE,
      startTime: "06:00",
      links: [{ habitId: habitoId, difficulty: "easy" }],
    });
    await eu.put(`/items/${item.id}/occurrences/${HOJE}/record`, { status: "done" });
    const res = await eu.post(`/items/${item.id}/convert`, { to: "event", durationMinutes: 45 });
    expect(res.statusCode, res.body).toBe(200);
    expect(corpo(res).item).toMatchObject({ type: "event", startTime: "06:00", durationMinutes: 45 });
    const dia = corpo(await eu.get(`/agenda/day?date=${HOJE}`));
    expect(dia.items[0]).toMatchObject({ type: "event", status: "went" });
    expect(await prisma.registroDePontos.count({ where: { usuarioId: eu.id } })).toBe(1);
    expect((await eu.post(`/items/${item.id}/convert`, { to: "event" })).statusCode).toBe(422);
  });

  it("vincular, trocar dificuldade e desvincular (vale para os próximos registros)", async () => {
    const item = await criarItem({ type: "activity", title: "Ler", date: HOJE });
    const outro = corpo(await eu.post("/habits", { name: "Leitura" })).habit.id;
    expect(corpo(await eu.put(`/items/${item.id}/links/${outro}`, { difficulty: "hard" })).item.links).toHaveLength(1);
    const trocado = corpo(await eu.put(`/items/${item.id}/links/${outro}`, { difficulty: "easy" }));
    expect(trocado.item.links[0]).toMatchObject({ habitId: outro, difficulty: "easy", points: 1 });
    await eu.put(`/items/${item.id}/links/${habitoId}`, { difficulty: "medium" });

    const r = corpo(await eu.put(`/items/${item.id}/occurrences/${HOJE}/record`, { status: "done" }));
    expect(r.habits.map((h: { today: { points: number } }) => h.today.points).sort()).toEqual([1, 2]);

    const detalhe = corpo(await eu.get(`/habits/${outro}`));
    expect(detalhe.links).toEqual([{ itemId: item.id, title: "Ler", type: "activity", recurring: false, difficulty: "easy" }]);

    expect(corpo(await eu.del(`/items/${item.id}/links/${outro}`)).item.links).toHaveLength(1);
    expect((await eu.del(`/items/${item.id}/links/${outro}`)).statusCode).toBe(404);
    // Os pontos já ganhos ficam.
    expect(await prisma.registroDePontos.count({ where: { habitoId: outro } })).toBe(1);
  });
});
