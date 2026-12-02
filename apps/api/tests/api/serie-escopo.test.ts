import { updateItemResponseSchema } from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/prisma.js";
import { type Cliente, corpo, criarApp, HOJE, limparBanco, novoUsuario, Relogio } from "./apoio.js";

/**
 * Série editada com escopo, de ponta a ponta pela API (hoje = quarta, 02/12/2026):
 * dividir por horário sem mexer no passado, texto em "todas" vale no passado,
 * exceções seguem a ocorrência e as que não acompanham voltam como aviso, excluir
 * "só esta" e "esta e as seguintes".
 */
const relogio = new Relogio();
let app: FastifyInstance;
let eu: Cliente;
let habitoId: string;
let original: string;
let nova: string;

type ItemDoDia = { itemId: string; title: string; startTime: string | null; status: string; date: string };
const doDia = async (data: string): Promise<ItemDoDia[]> => corpo(await eu.get(`/agenda/day?date=${data}`)).items;

beforeAll(async () => {
  app = await criarApp(relogio);
  await limparBanco();
  eu = await novoUsuario(app, relogio);
  habitoId = corpo(await eu.post("/habits", { name: "Saúde" })).habit.id;
  original = corpo(
    await eu.post("/items", {
      type: "activity",
      title: "Treino",
      date: "2026-11-28",
      startTime: "07:00",
      recurrence: { frequency: "daily" },
      links: [{ habitId: habitoId, difficulty: "medium" }],
    }),
  ).item.id;
  for (const dia of ["2026-11-29", "2026-12-01", HOJE]) {
    expect((await eu.put(`/items/${original}/occurrences/${dia}/record`, { status: "done" })).statusCode).toBe(200);
  }
});

afterAll(async () => {
  await limparBanco();
  await app.close();
  await prisma.$disconnect();
});

describe("série editada com escopo", () => {
  it("'só esta' move a ocorrência de sexta para sábado com outro título (exceção)", async () => {
    const res = await eu.patch(`/items/${original}`, {
      scope: "this",
      occurrenceDate: "2026-12-04",
      date: "2026-12-05",
      title: "Treino leve",
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(corpo(res).changed).toBe(true);
    expect(await doDia("2026-12-04")).toEqual([]);
    const sabado = await doDia("2026-12-05");
    expect(sabado.map((o) => [o.title, o.startTime])).toEqual([
      ["Treino", "07:00"],
      ["Treino leve", "07:00"],
    ]);
  });

  it("ocorrência registrada não vai para o futuro (422)", async () => {
    const res = await eu.patch(`/items/${original}`, { scope: "this", occurrenceDate: "2026-12-01", date: "2026-12-06" });
    expect(res.statusCode).toBe(422);
    expect(corpo(res).error).toMatchObject({ code: "RULE_VIOLATION", message: expect.stringMatching(/Desfaça o registro/) });
  });

  it("'esta e as seguintes' com horário novo divide a série em hoje; o passado fica", async () => {
    const res = await eu.patch(`/items/${original}`, { scope: "following", occurrenceDate: HOJE, startTime: "18:00" });
    expect(res.statusCode, res.body).toBe(200);
    const r = updateItemResponseSchema.parse(res.json());
    expect(r.changed).toBe(true);
    expect(r.discardedExceptions).toEqual([]);
    expect(r.createdItems).toHaveLength(1);
    nova = r.createdItems[0]!.id;
    // A de hoje já foi registrada: a agenda nova começa amanhã e copia vínculos.
    expect(r.item).toMatchObject({ id: original, recurrence: { end: { type: "until", date: HOJE } } });
    expect(r.createdItems[0]).toMatchObject({
      date: "2026-12-03",
      startTime: "18:00",
      title: "Treino",
      links: [{ habitId: habitoId, difficulty: "medium" }],
    });

    // Passado intacto: mesmos horários, status e pontos.
    for (const dia of ["2026-11-29", "2026-12-01", HOJE]) {
      expect(await doDia(dia)).toEqual([expect.objectContaining({ itemId: original, startTime: "07:00", status: "done" })]);
    }
    expect(await doDia("2026-11-30")).toEqual([expect.objectContaining({ itemId: original, status: "missed" })]);
    expect(await prisma.registroDePontos.count({ where: { usuarioId: eu.id, desfeitoEm: null } })).toBe(3);

    // Futuro na série nova; a exceção (4 → 5, "Treino leve") acompanhou.
    expect(await doDia("2026-12-03")).toEqual([expect.objectContaining({ itemId: nova, startTime: "18:00", status: "pending" })]);
    expect(await doDia("2026-12-04")).toEqual([]);
    const sabado = await doDia("2026-12-05");
    expect(sabado.map((o) => [o.itemId, o.title, o.startTime])).toEqual([
      [nova, "Treino leve", "07:00"],
      [nova, "Treino", "18:00"],
    ]);
  });

  it("título em 'todas' vale também no passado", async () => {
    const res = await eu.patch(`/items/${original}`, { scope: "all", occurrenceDate: "2026-11-30", title: "Treino A" });
    expect(res.statusCode, res.body).toBe(200);
    expect((await doDia("2026-11-29"))[0]).toMatchObject({ title: "Treino A", status: "done" });
    expect((await doDia(HOJE))[0]).toMatchObject({ title: "Treino A" });
  });

  it("regra nova em 'esta e as seguintes' devolve as exceções que não acompanharam", async () => {
    const res = await eu.patch(`/items/${nova}`, {
      scope: "following",
      occurrenceDate: "2026-12-03",
      recurrence: { frequency: "weekly", weekdays: [1] },
    });
    expect(res.statusCode, res.body).toBe(200);
    const r = updateItemResponseSchema.parse(res.json());
    expect(r.item).toMatchObject({ id: nova, date: "2026-12-07", recurrence: { frequency: "weekly", weekdays: [1] } });
    expect(r.discardedExceptions).toEqual([
      {
        originalDate: "2026-12-04",
        movedTo: { date: "2026-12-05", startTime: "07:00", durationMinutes: null },
        title: "Treino leve",
        description: null,
      },
    ]);
    expect(await doDia("2026-12-05")).toEqual([]);
    expect(await doDia("2026-12-07")).toEqual([expect.objectContaining({ itemId: nova, startTime: "18:00" })]);
  });

  it("excluir 'só esta' cancela a ocorrência; 'esta e as seguintes' encerra na véspera", async () => {
    const so = await eu.del(`/items/${nova}?scope=this&occurrenceDate=2026-12-14`);
    expect(corpo(so)).toEqual({ itemId: nova, itemDeleted: false });
    expect(await doDia("2026-12-14")).toEqual([]);
    expect(await doDia("2026-12-21")).toHaveLength(1);

    const seguintes = await eu.del(`/items/${nova}?scope=following&occurrenceDate=2026-12-21`);
    expect(corpo(seguintes)).toEqual({ itemId: nova, itemDeleted: false });
    expect(await doDia("2026-12-21")).toEqual([]);
    expect(await doDia("2026-12-07")).toHaveLength(1);

    // Série sem dizer a ocorrência: 422; ocorrência que não existe: 404.
    expect((await eu.del(`/items/${nova}?scope=this`)).statusCode).toBe(422);
    expect((await eu.del(`/items/${nova}?scope=this&occurrenceDate=2026-12-08`)).statusCode).toBe(404);
  });

  it("excluir 'todas' da original apaga o item, mas os pontos ganhos ficam no histórico", async () => {
    expect(corpo(await eu.del(`/items/${original}?scope=all`))).toEqual({ itemId: original, itemDeleted: true });
    expect(await doDia("2026-12-01")).toEqual([]);
    const pontos = await prisma.registroDePontos.findMany({ where: { usuarioId: eu.id } });
    expect(pontos).toHaveLength(3);
    expect(pontos.every((p) => p.registroDeOcorrenciaId === null && p.desfeitoEm === null)).toBe(true);
  });
});

describe("'esta e as seguintes' a partir de um dia passado: três pedaços", () => {
  it("original (texto antigo), intermediária (texto novo, horário antigo) e nova (os dois novos)", async () => {
    const id = corpo(
      await eu.post("/items", {
        type: "activity",
        title: "Leitura",
        date: "2026-11-28",
        startTime: "07:00",
        recurrence: { frequency: "daily" },
        links: [{ habitId: habitoId, difficulty: "easy" }],
      }),
    ).item.id;
    for (const d of ["2026-11-30", "2026-12-01"]) await eu.put(`/items/${id}/occurrences/${d}/record`, { status: "done" });
    const pontosAntes = await prisma.registroDePontos.findMany({ where: { registroDeOcorrencia: { itemId: id } } });

    const res = await eu.patch(`/items/${id}`, {
      scope: "following",
      occurrenceDate: "2026-11-30",
      title: "Leitura B",
      startTime: "21:00",
    });
    expect(res.statusCode, res.body).toBe(200);
    const r = updateItemResponseSchema.parse(res.json());
    expect(r.createdItems).toHaveLength(2);
    const [inter, nova2] = r.createdItems as [(typeof r.createdItems)[number], (typeof r.createdItems)[number]];
    expect(r.item).toMatchObject({ id, title: "Leitura", recurrence: { end: { type: "until", date: "2026-11-29" } } });
    expect(inter).toMatchObject({ title: "Leitura B", startTime: "07:00", date: "2026-11-30", links: [{ habitId: habitoId }] });
    expect(nova2).toMatchObject({ title: "Leitura B", startTime: "21:00", date: HOJE });

    const doItem = async (d: string) => (await doDia(d)).filter((o) => o.title.startsWith("Leitura"));
    expect(await doItem("2026-11-29")).toEqual([expect.objectContaining({ itemId: id, title: "Leitura" })]);
    for (const d of ["2026-11-30", "2026-12-01"]) {
      expect(await doItem(d)).toEqual([
        expect.objectContaining({ itemId: inter.id, title: "Leitura B", startTime: "07:00", status: "done" }),
      ]);
    }
    expect(await doItem(HOJE)).toEqual([expect.objectContaining({ itemId: nova2.id, startTime: "21:00", status: "pending" })]);

    // Os registros mudaram de série com os mesmos pontos (mesmas linhas, mesmo dia).
    const pontosDepois = await prisma.registroDePontos.findMany({
      where: { id: { in: pontosAntes.map((p) => p.id) } },
      include: { registroDeOcorrencia: true },
    });
    expect(pontosDepois).toHaveLength(2);
    expect(pontosDepois.every((p) => p.registroDeOcorrencia?.itemId === inter.id && p.desfeitoEm === null)).toBe(true);
  });
});
