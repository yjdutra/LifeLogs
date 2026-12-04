import { randomUUID } from "node:crypto";
import {
  dayResponseSchema,
  deviceResponseSchema,
  deviceTestResponseSchema,
  itemResponseSchema,
  pushDataSchema,
  updateItemResponseSchema,
} from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { RelogioDeLembretes, type Registro } from "../../src/dominio/notificacoes/index.js";
import type { MensagemDePush, RemetenteDePush, ResultadoDoEnvio } from "../../src/lib/fcm.js";
import { prisma } from "../../src/lib/prisma.js";
import { type Cliente, corpo, limparBanco, novoUsuario, Relogio } from "./apoio.js";

/**
 * Lembretes por item e push (decisão 2026-12-04), ponta a ponta no banco de teste:
 * relógio injetado, remetente falso (nada de rede) e o relógio dos lembretes chamado à
 * mão (cada `RelogioDeLembretes` é uma "instância" da API).
 *
 * Relógio: 2026-12-02 (quarta) 12:00 em São Paulo (UTC−3).
 */

const MIN = 60_000;
/** Instante de `HH:MM` em São Paulo num dia de dezembro de 2026 (UTC−3, sem verão). */
const sp = (data: string, hora: string, segundos = 0) =>
  new Date(Date.parse(`${data}T${hora}:00.000-03:00`) + segundos * 1000);

class RemetenteFalso implements RemetenteDePush {
  enviados: { token: string; mensagem: MensagemDePush }[] = [];
  invalidos = new Set<string>();
  passageiros = new Set<string>();
  async enviar(token: string, mensagem: MensagemDePush): Promise<ResultadoDoEnvio> {
    if (this.invalidos.has(token)) return { ok: false, motivo: "tokenInvalido", detalhe: "UNREGISTERED" };
    if (this.passageiros.has(token)) return { ok: false, motivo: "falha", detalhe: "FCM HTTP 503 UNAVAILABLE" };
    this.enviados.push({ token, mensagem });
    return { ok: true };
  }
}

/** Log que guarda tudo como texto (para provar que o token nunca aparece). */
function registroEmMemoria(): Registro & { linhas: string[] } {
  const linhas: string[] = [];
  const guardar = (nivel: string) => (o: object, m: string) => {
    linhas.push(`${nivel} ${m} ${JSON.stringify(o)}`);
  };
  return { linhas, info: guardar("info"), warn: guardar("warn"), error: guardar("error") };
}

/** Token com a cara de um do FCM (passa de 100 caracteres). */
const tokenFalso = () => `${randomUUID().replaceAll("-", "")}:APA91b${"Xy_-".repeat(36)}`;

let relogio: Relogio;
let remetente: RemetenteFalso;
let app: FastifyInstance;
let logDoApp: string[];
let eu: Cliente;
let outro: Cliente;

beforeEach(async () => {
  await limparBanco();
  relogio = new Relogio();
  remetente = new RemetenteFalso();
  logDoApp = [];
  app = await buildApp({
    relogio: () => relogio.agora,
    remetente,
    destinoDoLog: { write: (linha) => logDoApp.push(linha) },
  });
  await app.ready();
  eu = await novoUsuario(app, relogio);
  outro = await novoUsuario(app, relogio);
});

afterEach(async () => {
  await app.close();
});

afterAll(async () => {
  await limparBanco();
  await prisma.$disconnect();
});

async function registrarAparelho(c: Cliente, token = tokenFalso()): Promise<string> {
  const res = await c.post("/devices", { token, platform: "android" });
  expect(res.statusCode).toBe(200);
  return token;
}

async function criar(c: Cliente, item: Record<string, unknown>): Promise<string> {
  const res = await c.post("/items", item);
  expect(res.statusCode, res.body).toBe(201);
  return corpo(res).item.id as string;
}

/** Voltas de uma instância de `de` a `ate`, a cada `passo` (relógio de verdade: 60 s). */
async function voltas(instancia: RelogioDeLembretes, de: Date, ate: Date, passo = MIN): Promise<void> {
  for (let t = de.getTime(); t <= ate.getTime(); t += passo) await instancia.volta(new Date(t));
}

const enviadosPara = (token: string) => remetente.enviados.filter((e) => e.token === token);

/* ----------------------------------------------------------------- /devices */

describe("aparelhos", () => {
  it("POST /devices registra e reativa; a resposta não devolve o token", async () => {
    const token = tokenFalso();
    const res = await eu.post("/devices", { token, platform: "android" });
    expect(res.statusCode).toBe(200);
    const { device } = deviceResponseSchema.parse(corpo(res));
    expect(device).toMatchObject({ platform: "android", active: true });
    expect(res.body).not.toContain(token);

    await prisma.dispositivoPush.update({ where: { token }, data: { ativo: false } });
    const de_novo = deviceResponseSchema.parse(corpo(await eu.post("/devices", { token, platform: "android" })));
    expect(de_novo.device).toMatchObject({ id: device.id, active: true });
    expect(await prisma.dispositivoPush.count({ where: { usuarioId: eu.id } })).toBe(1);
  });

  it("aparelho que já era de outra conta muda de dono", async () => {
    const token = await registrarAparelho(outro);
    await registrarAparelho(eu, token);
    const linha = await prisma.dispositivoPush.findUniqueOrThrow({ where: { token } });
    expect(linha.usuarioId).toBe(eu.id);
    expect(await prisma.dispositivoPush.count({ where: { usuarioId: outro.id } })).toBe(0);
  });

  it("DELETE /devices/:token tira só da própria conta, é idempotente e o token não vai para o log", async () => {
    const meu = await registrarAparelho(eu);
    const dele = await registrarAparelho(outro);

    expect((await eu.del(`/devices/${encodeURIComponent(meu)}`)).statusCode).toBe(204);
    expect((await eu.del(`/devices/${encodeURIComponent(meu)}`)).statusCode).toBe(204);
    expect(await prisma.dispositivoPush.count({ where: { token: meu } })).toBe(0);

    // O token de outra conta: 204 (não revela nada) e o aparelho dele continua lá, ativo.
    expect((await eu.del(`/devices/${encodeURIComponent(dele)}`)).statusCode).toBe(204);
    expect(await prisma.dispositivoPush.findUniqueOrThrow({ where: { token: dele } })).toMatchObject({ ativo: true });

    const log = logDoApp.join("\n");
    expect(log).toContain("/devices/[redigido]");
    expect(log).not.toContain(meu);
    expect(log).not.toContain(dele);
  });

  it("entrada fora do contrato: 422; sem login: 401", async () => {
    expect((await eu.post("/devices", { token: "curto", platform: "android" })).statusCode).toBe(422);
    expect((await eu.post("/devices", { token: tokenFalso(), platform: "web" })).statusCode).toBe(422);
    expect((await app.inject({ method: "POST", url: "/devices", payload: { token: tokenFalso(), platform: "android" } })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/devices/test" })).statusCode).toBe(401);
  });
});

describe("POST /devices/test", () => {
  it("envia aos aparelhos ativos da conta, e só a eles", async () => {
    const a = await registrarAparelho(eu);
    const b = await registrarAparelho(eu);
    const dele = await registrarAparelho(outro);
    const res = await eu.post("/devices/test");
    expect(res.statusCode).toBe(200);
    expect(deviceTestResponseSchema.parse(corpo(res))).toEqual({ devices: 2, sent: 2, deactivated: 0, failed: 0 });
    expect(remetente.enviados.map((e) => e.token).sort()).toEqual([a, b].sort());
    expect(enviadosPara(dele)).toHaveLength(0);
    expect(pushDataSchema.parse(remetente.enviados[0]!.mensagem.dados)).toEqual({ kind: "test" });
  });

  it("token inválido desativa o aparelho; falha passageira só conta", async () => {
    const bom = await registrarAparelho(eu);
    const morto = await registrarAparelho(eu);
    const instavel = await registrarAparelho(eu);
    remetente.invalidos.add(morto);
    remetente.passageiros.add(instavel);
    const res = await eu.post("/devices/test");
    expect(corpo(res)).toEqual({ devices: 3, sent: 1, deactivated: 1, failed: 1 });
    expect(await prisma.dispositivoPush.findUniqueOrThrow({ where: { token: morto } })).toMatchObject({ ativo: false });
    expect(await prisma.dispositivoPush.findUniqueOrThrow({ where: { token: instavel } })).toMatchObject({ ativo: true });
    expect(enviadosPara(bom)).toHaveLength(1);

    // Desativado não recebe mais.
    remetente.enviados = [];
    expect(corpo(await eu.post("/devices/test"))).toMatchObject({ devices: 2 });
    expect(enviadosPara(morto)).toHaveLength(0);
  });

  it("sem aparelho ativo, ou sem FCM configurado: 422 com mensagem", async () => {
    const sem = await eu.post("/devices/test");
    expect(sem.statusCode).toBe(422);
    expect(corpo(sem).error).toMatchObject({ code: "RULE_VIOLATION", message: expect.stringMatching(/Nenhum aparelho/) });

    const semFcm = await buildApp({ relogio: () => relogio.agora, remetente: null });
    await semFcm.ready();
    try {
      const c = await novoUsuario(semFcm, relogio);
      await registrarAparelho(c);
      const res = await c.post("/devices/test");
      expect(res.statusCode).toBe(422);
      expect(corpo(res).error.message).toMatch(/não está configurado/);
    } finally {
      await semFcm.close();
    }
  });
});

/* -------------------------------------------------------- campo no item */

describe("reminderMinutesBefore no item e na ocorrência", () => {
  it("criar, ler, ocorrência do dia e PATCH; sem hora é RULE_VIOLATION", async () => {
    const id = await criar(eu, { type: "event", title: "Dentista", date: "2026-12-02", startTime: "14:00", reminderMinutesBefore: 10 });
    expect(itemResponseSchema.parse(corpo(await eu.get(`/items/${id}`))).item.reminderMinutesBefore).toBe(10);
    const dia = dayResponseSchema.parse(corpo(await eu.get("/agenda/day?date=2026-12-02")));
    expect(dia.items[0]).toMatchObject({ itemId: id, reminderMinutesBefore: 10 });

    const padrao = await criar(eu, { type: "activity", title: "Ler", date: "2026-12-02" });
    expect(corpo(await eu.get(`/items/${padrao}`)).item.reminderMinutesBefore).toBeNull();

    const semHora = await eu.post("/items", { type: "activity", title: "Ler", date: "2026-12-02", reminderMinutesBefore: 5 });
    expect(semHora.statusCode).toBe(422);
    expect(corpo(semHora).error.code).toBe("RULE_VIOLATION");
    const diaInteiro = await eu.patch(`/items/${id}`, { startTime: null });
    expect(corpo(diaInteiro).error).toMatchObject({ code: "RULE_VIOLATION", message: expect.stringMatching(/Lembrete só vale/) });
    expect((await eu.post("/items", { type: "event", title: "X", date: "2026-12-02", startTime: "10:00", reminderMinutesBefore: 1441 })).statusCode).toBe(422);

    const mudou = updateItemResponseSchema.parse(corpo(await eu.patch(`/items/${id}`, { reminderMinutesBefore: 30 })));
    expect(mudou.item?.reminderMinutesBefore).toBe(30);
    const tirou = updateItemResponseSchema.parse(corpo(await eu.patch(`/items/${id}`, { startTime: null, reminderMinutesBefore: null })));
    expect(tirou.item).toMatchObject({ startTime: null, reminderMinutesBefore: null });
  });

  it("série: this (só a ocorrência), following (divide) e all (a série)", async () => {
    const id = await criar(eu, {
      type: "event",
      title: "Aula",
      date: "2026-12-03",
      startTime: "08:00",
      recurrence: { frequency: "daily" },
      reminderMinutesBefore: 10,
    });
    const so = await eu.patch(`/items/${id}`, { scope: "this", occurrenceDate: "2026-12-04", reminderMinutesBefore: 30 });
    expect(so.statusCode).toBe(200);
    const ocorrencias = async (data: string) => corpo(await eu.get(`/agenda/day?date=${data}`)).items as { itemId: string; reminderMinutesBefore: number | null }[];
    expect((await ocorrencias("2026-12-04"))[0]!.reminderMinutesBefore).toBe(30);
    expect((await ocorrencias("2026-12-05"))[0]!.reminderMinutesBefore).toBe(10);
    expect(corpo(await eu.get(`/items/${id}`)).item.reminderMinutesBefore).toBe(10);

    const todas = updateItemResponseSchema.parse(
      corpo(await eu.patch(`/items/${id}`, { scope: "all", occurrenceDate: "2026-12-05", reminderMinutesBefore: 15 })),
    );
    expect(todas).toMatchObject({ changed: true, createdItems: [], item: { id, reminderMinutesBefore: 15 } });
    // O próprio da 04/12 continua (como um título próprio).
    expect((await ocorrencias("2026-12-04"))[0]!.reminderMinutesBefore).toBe(30);

    const seguintes = updateItemResponseSchema.parse(
      corpo(await eu.patch(`/items/${id}`, { scope: "following", occurrenceDate: "2026-12-06", reminderMinutesBefore: null })),
    );
    expect(seguintes.item).toMatchObject({ id, reminderMinutesBefore: 15 });
    expect(seguintes.createdItems).toHaveLength(1);
    expect(seguintes.createdItems[0]).toMatchObject({ date: "2026-12-06", reminderMinutesBefore: null });
    expect((await ocorrencias("2026-12-07"))[0]!.reminderMinutesBefore).toBeNull();
  });
});

/* ------------------------------------------------------------- o relógio */

describe("relógio dos lembretes", () => {
  it("evento: avisa uma vez, N min antes, com título, corpo e link", async () => {
    const token = await registrarAparelho(eu);
    const id = await criar(eu, { type: "event", title: "Desligar", date: "2026-12-02", startTime: "14:00", reminderMinutesBefore: 10 });
    const instancia = new RelogioDeLembretes(remetente, registroEmMemoria());

    await voltas(instancia, sp("2026-12-02", "13:40"), sp("2026-12-02", "13:49"));
    expect(remetente.enviados).toHaveLength(0);
    await voltas(instancia, sp("2026-12-02", "13:50"), sp("2026-12-02", "14:30"));
    expect(remetente.enviados).toHaveLength(1);
    const { mensagem } = remetente.enviados[0]!;
    expect(remetente.enviados[0]!.token).toBe(token);
    expect(mensagem.titulo).toBe("Desligar");
    expect(mensagem.corpo).toBe("Começa em 10 min · 14:00");
    expect(pushDataSchema.parse(mensagem.dados)).toEqual({
      kind: "reminder",
      url: `lifelogs://item/${id}?data=2026-12-02`,
      itemId: id,
      originalDate: "2026-12-02",
      date: "2026-12-02",
    });
    expect(await prisma.notificacaoEnviada.count({ where: { itemId: id } })).toBe(1);
  });

  it("atividade com hora e lembrete 'na hora': 'Agora · HH:MM'", async () => {
    await registrarAparelho(eu);
    await criar(eu, { type: "activity", title: "Remédio", date: "2026-12-02", startTime: "13:00", reminderMinutesBefore: 0 });
    const instancia = new RelogioDeLembretes(remetente, registroEmMemoria());
    await voltas(instancia, sp("2026-12-02", "12:58"), sp("2026-12-02", "13:02"));
    expect(remetente.enviados.map((e) => [e.mensagem.titulo, e.mensagem.corpo])).toEqual([["Remédio", "Agora · 13:00"]]);
  });

  it("série diária: um aviso por dia, sem repetir entre voltas", async () => {
    await registrarAparelho(eu);
    await criar(eu, { type: "event", title: "Aula", date: "2026-12-03", startTime: "08:00", recurrence: { frequency: "daily" }, reminderMinutesBefore: 15 });
    const instancia = new RelogioDeLembretes(remetente, registroEmMemoria());
    // Passo de 9 min (dentro do atraso máximo), por três dias.
    await voltas(instancia, sp("2026-12-03", "00:00"), sp("2026-12-05", "23:59"), 9 * MIN);
    expect(remetente.enviados).toHaveLength(3);
    expect(await prisma.notificacaoEnviada.findMany({ select: { dataOriginal: true }, orderBy: { dataOriginal: "asc" } })).toEqual(
      ["2026-12-03", "2026-12-04", "2026-12-05"].map((d) => ({ dataOriginal: new Date(`${d}T00:00:00Z`) })),
    );
  });

  it("exceção movida avisa na hora nova; cancelada não avisa", async () => {
    await registrarAparelho(eu);
    const id = await criar(eu, { type: "event", title: "Aula", date: "2026-12-03", startTime: "08:00", recurrence: { frequency: "daily" }, reminderMinutesBefore: 10 });
    expect((await eu.patch(`/items/${id}`, { scope: "this", occurrenceDate: "2026-12-04", startTime: "16:00" })).statusCode).toBe(200);
    expect((await eu.del(`/items/${id}?scope=this&occurrenceDate=2026-12-03`)).statusCode).toBe(200);
    const instancia = new RelogioDeLembretes(remetente, registroEmMemoria());
    await voltas(instancia, sp("2026-12-03", "00:00"), sp("2026-12-04", "23:59"), 5 * MIN);
    expect(remetente.enviados.map((e) => [e.mensagem.dados.originalDate, e.mensagem.corpo])).toEqual([
      ["2026-12-04", "Começa em 10 min · 16:00"],
    ]);
  });

  it("ocorrência já registrada não avisa", async () => {
    await registrarAparelho(eu);
    const id = await criar(eu, { type: "event", title: "Reunião", date: "2026-12-02", startTime: "14:00", reminderMinutesBefore: 10 });
    expect((await eu.put(`/items/${id}/occurrences/2026-12-02/record`, { status: "went" })).statusCode).toBe(200);
    const instancia = new RelogioDeLembretes(remetente, registroEmMemoria());
    await voltas(instancia, sp("2026-12-02", "13:45"), sp("2026-12-02", "14:00"));
    expect(remetente.enviados).toHaveLength(0);
    expect(await prisma.notificacaoEnviada.count()).toBe(0);
  });

  it("duas instâncias não duplicam (nem em sequência, nem ao mesmo tempo)", async () => {
    await registrarAparelho(eu);
    await criar(eu, { type: "event", title: "A", date: "2026-12-02", startTime: "14:00", reminderMinutesBefore: 10 });
    await criar(eu, { type: "event", title: "B", date: "2026-12-02", startTime: "15:00", reminderMinutesBefore: 10 });
    const a = new RelogioDeLembretes(remetente, registroEmMemoria());
    const b = new RelogioDeLembretes(remetente, registroEmMemoria());

    // Em sequência: A pega, B vê que já foi.
    await a.volta(sp("2026-12-02", "13:50", 20));
    const rb = await b.volta(sp("2026-12-02", "13:50", 40));
    expect(remetente.enviados.map((e) => e.mensagem.titulo)).toEqual(["A"]);
    expect(rb).toMatchObject({ devidos: 1, jaEnviados: 1, enviados: 0 });

    // Ao mesmo tempo: só uma reserva vence.
    const [r1, r2] = await Promise.all([a.volta(sp("2026-12-02", "14:50", 10)), b.volta(sp("2026-12-02", "14:50", 10))]);
    expect(remetente.enviados.map((e) => e.mensagem.titulo)).toEqual(["A", "B"]);
    expect((r1?.enviados ?? 0) + (r2?.enviados ?? 0)).toBe(1);
    expect((r1?.jaEnviados ?? 0) + (r2?.jaEnviados ?? 0)).toBe(1);
  });

  it("atraso de mais de 10 min não envia; dentro do limite, recupera com o tempo que falta", async () => {
    await registrarAparelho(eu);
    await criar(eu, { type: "event", title: "Tarde", date: "2026-12-02", startTime: "14:00", reminderMinutesBefore: 10 });
    // Instância que subiu tarde (deploy): 11 min depois do disparo das 13:50.
    expect(await new RelogioDeLembretes(remetente, registroEmMemoria()).volta(sp("2026-12-02", "14:01"))).toMatchObject({ devidos: 0 });
    // Instância parada 35 min: a janela volta só 10 min.
    const parada = new RelogioDeLembretes(remetente, registroEmMemoria());
    await parada.volta(sp("2026-12-02", "13:30"));
    await parada.volta(sp("2026-12-02", "14:05"));
    expect(remetente.enviados).toHaveLength(0);

    // Subiu 8 min depois do disparo: ainda vale, e o corpo diz o que falta.
    await new RelogioDeLembretes(remetente, registroEmMemoria()).volta(sp("2026-12-02", "13:58"));
    expect(remetente.enviados.map((e) => e.mensagem.corpo)).toEqual(["Começa em 2 min · 14:00"]);
  });

  it("token inválido desativa o aparelho; os outros recebem", async () => {
    const bom = await registrarAparelho(eu);
    const morto = await registrarAparelho(eu);
    remetente.invalidos.add(morto);
    await criar(eu, { type: "event", title: "A", date: "2026-12-02", startTime: "14:00", reminderMinutesBefore: 10 });
    await criar(eu, { type: "event", title: "B", date: "2026-12-02", startTime: "15:00", reminderMinutesBefore: 10 });
    const instancia = new RelogioDeLembretes(remetente, registroEmMemoria());
    expect(await instancia.volta(sp("2026-12-02", "13:50", 30))).toMatchObject({ enviados: 1, desativados: 1 });
    expect(await prisma.dispositivoPush.findUniqueOrThrow({ where: { token: morto } })).toMatchObject({ ativo: false });
    await instancia.volta(sp("2026-12-02", "14:50", 30));
    expect(enviadosPara(bom)).toHaveLength(2);
    expect(enviadosPara(morto)).toHaveLength(0);
  });

  it("isolamento: o lembrete de uma conta só vai para os aparelhos dela", async () => {
    const meu = await registrarAparelho(eu);
    const dele = await registrarAparelho(outro);
    await criar(eu, { type: "event", title: "Meu", date: "2026-12-02", startTime: "14:00", reminderMinutesBefore: 10 });
    await criar(outro, { type: "event", title: "Dele", date: "2026-12-02", startTime: "14:00", reminderMinutesBefore: 5 });
    const instancia = new RelogioDeLembretes(remetente, registroEmMemoria());
    await voltas(instancia, sp("2026-12-02", "13:45"), sp("2026-12-02", "14:00"));
    expect(enviadosPara(meu).map((e) => e.mensagem.titulo)).toEqual(["Meu"]);
    expect(enviadosPara(dele).map((e) => e.mensagem.titulo)).toEqual(["Dele"]);
  });

  it("conta sem aparelho ativo não gasta reserva; sem FCM, só registra no log", async () => {
    await criar(eu, { type: "event", title: "Sem aparelho", date: "2026-12-02", startTime: "14:00", reminderMinutesBefore: 10 });
    const log = registroEmMemoria();
    await voltas(new RelogioDeLembretes(remetente, log), sp("2026-12-02", "13:45"), sp("2026-12-02", "13:55"));
    expect(await prisma.notificacaoEnviada.count()).toBe(0);

    const token = await registrarAparelho(eu);
    const semFcm = new RelogioDeLembretes(null, log);
    expect(await semFcm.volta(sp("2026-12-02", "13:51"))).toMatchObject({ devidos: 1, naoEnviados: 1, enviados: 0 });
    expect(await prisma.notificacaoEnviada.count()).toBe(0);
    expect(log.linhas.join("\n")).toMatch(/FCM não está configurado/);
    expect(log.linhas.join("\n")).not.toContain(token);
  });

  it("ligado no app (LEMBRETES_ATIVOS): a primeira volta roda quando o app fica pronto", async () => {
    await registrarAparelho(eu);
    await criar(eu, { type: "event", title: "Deploy", date: "2026-12-02", startTime: "14:00", reminderMinutesBefore: 10 });
    const outroRelogio = new Relogio(sp("2026-12-02", "13:55").toISOString());
    const comRelogio = await buildApp({ relogio: () => outroRelogio.agora, remetente, lembretesAtivos: true });
    await comRelogio.ready();
    for (let i = 0; i < 100 && remetente.enviados.length === 0; i++) await new Promise((r) => setTimeout(r, 20));
    await comRelogio.close();
    expect(remetente.enviados.map((e) => e.mensagem.corpo)).toEqual(["Começa em 5 min · 14:00"]);
  });

  it("os logs da volta nunca trazem o token", async () => {
    const bom = await registrarAparelho(eu);
    const morto = await registrarAparelho(eu);
    remetente.invalidos.add(morto);
    await criar(eu, { type: "event", title: "A", date: "2026-12-02", startTime: "14:00", reminderMinutesBefore: 10 });
    const log = registroEmMemoria();
    await new RelogioDeLembretes(remetente, log).volta(sp("2026-12-02", "13:50", 30));
    const texto = log.linhas.join("\n");
    expect(texto).toMatch(/lembrete enviado/);
    expect(texto).not.toContain(bom);
    expect(texto).not.toContain(morto);
  });
});
