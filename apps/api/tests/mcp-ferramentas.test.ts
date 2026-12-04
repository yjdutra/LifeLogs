import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { gerarHashDeSenha } from "../src/dominio/conta/index.js";
import { prisma } from "../src/lib/prisma.js";
import { HOJE, limparBanco, Relogio, SENHA } from "./api/apoio.js";

/**
 * Ferramentas de produto do /mcp de ponta a ponta: o app escuta numa porta efêmera, um
 * `Client` do SDK chama as ferramentas como o agente do OpenBot faria, e o banco de teste
 * confere o que ficou gravado. Hoje = 2026-12-02 (quarta), 12:00 em São Paulo.
 */

const relogio = new Relogio();
let app: FastifyInstance;
let cliente: Client;

async function conectar(opcoes: { emailDeCadastro?: string | null } = {}) {
  const a = await buildApp({ relogio: () => relogio.agora, emailDeCadastro: opcoes.emailDeCadastro ?? null });
  const endereco = await a.listen({ port: 0, host: "127.0.0.1" });
  const c = new Client({ name: "teste-organizador", version: "0.0.0" });
  await c.connect(new StreamableHTTPClientTransport(new URL("/mcp", endereco)));
  return { app: a, cliente: c };
}

beforeAll(async () => {
  ({ app, cliente } = await conectar());
});

afterAll(async () => {
  await cliente?.close();
  await app?.close();
  await limparBanco();
  await prisma.$disconnect();
});

let usuarioId: string;

async function criarConta(email = "dono@exemplo.com"): Promise<string> {
  const u = await prisma.usuario.create({
    data: { email, senhaHash: await gerarHashDeSenha(SENHA), fuso: "America/Sao_Paulo" },
  });
  return u.id;
}

beforeEach(async () => {
  relogio.agora = new Date("2026-12-02T15:00:00.000Z");
  await limparBanco();
  usuarioId = await criarConta();
});

interface Resposta {
  texto: string;
  erro: boolean;
}

async function chamar(nome: string, args: Record<string, unknown> = {}, c = cliente): Promise<Resposta> {
  const r = (await c.callTool({ name: nome, arguments: args })) as CallToolResult;
  const [primeiro] = r.content;
  return { texto: primeiro?.type === "text" ? primeiro.text : "", erro: r.isError === true };
}

async function ok(nome: string, args: Record<string, unknown> = {}): Promise<string> {
  const r = await chamar(nome, args);
  if (r.erro) throw new Error(`${nome} falhou: ${r.texto}`);
  return r.texto;
}

/** O primeiro `campo=<uuid>` do texto. */
function id(texto: string, campo: "itemId" | "habitId" | "entryId"): string {
  const m = new RegExp(`${campo}=([0-9a-f-]{36})`).exec(texto);
  if (!m) throw new Error(`sem ${campo} em: ${texto}`);
  return m[1]!;
}

async function novoHabito(args: Record<string, unknown> = {}): Promise<string> {
  return id(await ok("create_habit", { name: "Saúde", ...args }), "habitId");
}

async function novaAtividadeDiaria(habitId: string, date = HOJE, dificuldade = "medium"): Promise<string> {
  const texto = await ok("create_activity", {
    title: "Alongar",
    date,
    repeat: { frequency: "daily" },
    habits: [{ habitId, difficulty: dificuldade }],
  });
  return id(texto, "itemId");
}

const TODAS = [
  "get_status",
  "get_today",
  "list_agenda",
  "list_habits",
  "get_habit_history",
  "create_event",
  "create_activity",
  "update_item",
  "delete_item",
  "convert_item",
  "complete_activity",
  "check_in",
  "undo_record",
  "create_habit",
  "update_habit",
  "link_habit",
  "unlink_habit",
  "log_habit",
  "undo_habit_log",
  "batch",
];

describe("servidor", () => {
  it("anuncia todas as ferramentas, com anotações de leitura e exclusão", async () => {
    const { tools } = await cliente.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...TODAS].sort());
    const porNome = new Map(tools.map((t) => [t.name, t]));
    expect(porNome.get("list_agenda")?.annotations?.readOnlyHint).toBe(true);
    expect(porNome.get("delete_item")?.annotations?.destructiveHint).toBe(true);
    expect(porNome.get("create_event")?.annotations?.readOnlyHint).toBe(false);
  });

  it("as instructions ensinam as regras e dizem que não há projetos", () => {
    const instrucoes = cliente.getInstructions() ?? "";
    for (const trecho of [
      "check_in",
      "complete_activity",
      "fácil (easy) 1 ponto",
      "Meta diária por hábito",
      "só ontem recupera",
      "following",
      "não mexe no passado",
      "vários hábitos",
      "Projetos e kanban ainda não existem",
    ]) {
      expect(instrucoes).toContain(trecho);
    }
  });
});

describe("conta única", () => {
  it("sem conta: erro claro pedindo para criar a conta no app", async () => {
    await limparBanco();
    const r = await chamar("get_today");
    expect(r.erro).toBe(true);
    expect(r.texto).toContain("crie a conta no app");
  });

  it("get_status funciona mesmo sem conta", async () => {
    await limparBanco();
    expect(await chamar("get_status")).toEqual({ texto: "LifeLogs ok · banco up", erro: false });
  });

  it("mais de uma conta sem SIGNUP_EMAIL: recusa", async () => {
    await criarConta("outra@exemplo.com");
    const r = await chamar("list_habits");
    expect(r.erro).toBe(true);
    expect(r.texto).toContain("mais de uma conta");
  });

  it("mais de uma conta: usa a de SIGNUP_EMAIL", async () => {
    const outra = await criarConta("outra@exemplo.com");
    const segundo = await conectar({ emailDeCadastro: "Outra@Exemplo.com" });
    try {
      const r = await chamar("create_habit", { name: "Ler" }, segundo.cliente);
      expect(r.erro).toBe(false);
      const h = await prisma.habito.findUniqueOrThrow({ where: { id: id(r.texto, "habitId") } });
      expect(h.usuarioId).toBe(outra);
    } finally {
      await segundo.cliente.close();
      await segundo.app.close();
    }
  });
});

describe("hábitos", () => {
  it("create_habit grava criado por IA, com dias por sigla pt e en", async () => {
    const texto = await ok("create_habit", { name: "Ler", dailyGoal: 3, activeDays: ["seg", "wed", "sex", "seg"] });
    expect(texto).toContain("criado por IA");
    expect(texto).toContain("dias ativos: seg, qua, sex");
    const h = await prisma.habito.findUniqueOrThrow({ where: { id: id(texto, "habitId") } });
    expect(h).toMatchObject({ criadoPorIa: true, metaDiaria: 3, diasAtivos: [1, 3, 5], usuarioId });
  });

  it("create_habit com sigla desconhecida ou meta 0: erro de validação", async () => {
    expect((await chamar("create_habit", { name: "X", activeDays: ["segunda"] })).erro).toBe(true);
    expect((await chamar("create_habit", { name: "X", dailyGoal: 0 })).erro).toBe(true);
    expect(await prisma.habito.count()).toBe(0);
  });

  it("list_habits mostra meta, dias ativos, hoje x/meta, ofensiva e fuso", async () => {
    const habitId = await novoHabito({ activeDays: ["seg", "ter", "qua", "qui", "sex"] });
    const texto = await ok("list_habits");
    expect(texto).toContain("fuso America/Sao_Paulo");
    expect(texto).toContain(`habitId=${habitId}`);
    expect(texto).toContain("hoje 0/4 pts");
    expect(texto).toContain("ofensiva 0 dias");
    expect(texto).toContain("dias ativos: seg, ter, qua, qui, sex");
  });

  it("update_habit muda meta e dias, arquiva e desarquiva", async () => {
    const habitId = await novoHabito();
    expect(await ok("update_habit", { habitId, dailyGoal: 6, activeDays: ["sab", "dom"] })).toContain(
      "meta 6/dia · dias ativos: sab, dom",
    );
    expect(await ok("update_habit", { habitId, archived: true })).toContain("arquivado");
    expect(await ok("list_habits", { status: "archived" })).toContain(habitId);
    expect(await ok("update_habit", { habitId, archived: false })).not.toContain("arquivado");
  });

  it("update_habit sem nada para mudar ou id inexistente: erro", async () => {
    const habitId = await novoHabito();
    const vazio = await chamar("update_habit", { habitId });
    expect(vazio).toMatchObject({ erro: true });
    expect(vazio.texto).toContain("Nada foi alterado");
    const sumido = await chamar("update_habit", { habitId: "00000000-0000-4000-8000-000000000000", name: "X" });
    expect(sumido.erro).toBe(true);
    expect(sumido.texto).toContain("NOT_FOUND");
  });

  it("log_habit soma pontos com entryId; undo_habit_log tira", async () => {
    const habitId = await novoHabito();
    const texto = await ok("log_habit", { habitId, difficulty: "hard", description: "corri" });
    expect(texto).toContain("+3 pts");
    expect(texto).toContain("hoje 3/4 pts");
    const entryId = id(texto, "entryId");
    const p = await prisma.registroDePontos.findUniqueOrThrow({ where: { id: entryId } });
    expect(p.criadoPorIa).toBe(true);

    const desfeito = await ok("undo_habit_log", { entryId });
    expect(desfeito).toContain("−3 pts");
    expect(desfeito).toContain("hoje 0/4 pts");
  });

  it("log_habit no futuro ou em hábito arquivado: RULE_VIOLATION", async () => {
    const habitId = await novoHabito();
    const futuro = await chamar("log_habit", { habitId, difficulty: "easy", date: "2026-12-03" });
    expect(futuro.erro).toBe(true);
    expect(futuro.texto).toContain("RULE_VIOLATION");
    await ok("update_habit", { habitId, archived: true });
    expect((await chamar("log_habit", { habitId, difficulty: "easy" })).erro).toBe(true);
    expect((await chamar("undo_habit_log", { entryId: "00000000-0000-4000-8000-000000000000" })).erro).toBe(true);
  });

  it("congelamento: antes de ontem só corrige o histórico, sem ofensiva", async () => {
    const habitId = await novoHabito();
    relogio.avancarDias(3); // hoje = 2026-12-05
    const congelado = await ok("log_habit", { habitId, difficulty: "medium", date: "2026-12-02" });
    expect(congelado).toContain("só histórico");
    expect(congelado).toContain("ofensiva 0 dias");

    const ontem = await ok("log_habit", { habitId, difficulty: "medium", date: "2026-12-04" });
    expect(ontem).not.toContain("só histórico");
    expect(ontem).toContain("ofensiva 1 dia");

    const historico = await ok("get_habit_history", { habitId, from: "2026-12-02", to: "2026-12-05" });
    expect(historico).toContain("2026-12-02 (qua): 2/4 pts · sem registro (quebrou a ofensiva)");
    expect(historico).toContain("2026-12-04 (sex): 2/4 pts · ofensiva mantida");
    expect(historico).toContain("No período: 4 pts");
  });
});

describe("agenda", () => {
  it("create_activity diária vinculada: itemId, primeira data, criado por IA", async () => {
    const habitId = await novoHabito();
    const texto = await ok("create_activity", {
      title: "Alongar",
      date: HOJE,
      startTime: "07:30",
      repeat: { frequency: "daily", count: 10 },
      habits: [{ habitId, difficulty: "medium" }],
    });
    expect(texto).toContain("todo dia, 10 vezes");
    expect(texto).toContain("Saúde");
    expect(texto).toContain(`complete_activity(itemId=${id(texto, "itemId")}, date=2026-12-02)`);
    const item = await prisma.itemDeAgenda.findUniqueOrThrow({ where: { id: id(texto, "itemId") } });
    expect(item.criadoPorIa).toBe(true);
  });

  it("create_event com dias por sigla e vários hábitos", async () => {
    const a = await novoHabito();
    const b = await novoHabito({ name: "Foco" });
    const texto = await ok("create_event", {
      title: "Academia",
      date: HOJE,
      startTime: "18:00",
      durationMinutes: 90,
      repeat: { frequency: "weekly", weekdays: ["sex", "mon", "qua"] },
      habits: [
        { habitId: a, difficulty: "hard" },
        { habitId: b, difficulty: "easy" },
      ],
    });
    expect(texto).toContain("18:00–19:30");
    expect(texto).toContain("toda semana: seg, qua, sex");
    expect(texto).toMatch(/Saúde .*difícil, 3 pts.*Foco .*fácil, 1 pt\)/);
  });

  it("repetições mensais e a cada N semanas", async () => {
    const t1 = await ok("create_activity", {
      title: "Contas",
      date: HOJE,
      repeat: { frequency: "monthlyWeek", weekOfMonth: -1, weekday: "sex", until: "2027-06-30" },
    });
    expect(t1).toContain("todo mês na última sex, até 2027-06-30");
    const t2 = await ok("create_event", {
      title: "Reunião",
      date: HOJE,
      repeat: { frequency: "weekly", interval: 2, weekdays: ["ter"] },
    });
    expect(t2).toContain("a cada 2 semanas: ter");
    const t3 = await ok("create_activity", { title: "Aluguel", date: HOJE, repeat: { frequency: "monthlyDay", monthDay: 10 } });
    expect(t3).toContain("todo mês no dia 10");
  });

  it("repetição incompleta ou hábito arquivado: erro e nada criado", async () => {
    const semDias = await chamar("create_activity", { title: "X", date: HOJE, repeat: { frequency: "weekly" } });
    expect(semDias.erro).toBe(true);
    expect(semDias.texto).toContain("weekdays");
    const habitId = await novoHabito();
    await ok("update_habit", { habitId, archived: true });
    const arquivado = await chamar("create_event", { title: "X", date: HOJE, habits: [{ habitId, difficulty: "easy" }] });
    expect(arquivado.erro).toBe(true);
    expect(arquivado.texto).toContain("RULE_VIOLATION");
    expect(await prisma.itemDeAgenda.count()).toBe(0);
  });

  it("get_today: itens com status e ids, hábitos, ofensiva e fuso", async () => {
    const habitId = await novoHabito();
    const itemId = await novaAtividadeDiaria(habitId);
    const texto = await ok("get_today");
    expect(texto).toContain("Hoje 2026-12-02 (qua) · agora 12:00 · fuso America/Sao_Paulo");
    expect(texto).toContain(`atividade "Alongar" · pendente · itemId=${itemId} · date=2026-12-02`);
    expect(texto).toContain(`habitId=${habitId}`);
    expect(texto).toContain("Ofensiva geral: 0 dias");
  });

  it("complete_activity pontua e marca registrado por IA; undo_record tira", async () => {
    const habitId = await novoHabito();
    const itemId = await novaAtividadeDiaria(habitId);
    const feito = await ok("complete_activity", { itemId, date: HOJE });
    expect(feito).toContain("status agora: feito (registrado por IA)");
    expect(feito).toContain("hoje 2/4 pts");
    expect(feito).toContain(`undo_record(itemId=${itemId}, date=2026-12-02)`);
    const r = await prisma.registroDeOcorrencia.findFirstOrThrow({ where: { itemId } });
    expect(r.registradoPorIa).toBe(true);
    expect(await ok("list_habits")).toContain("hoje 2/4 pts · ofensiva 1 dia (mantida hoje)");

    const desfeito = await ok("undo_record", { itemId, date: HOJE });
    expect(desfeito).toContain("status agora: pendente");
    expect(desfeito).toContain("hoje 0/4 pts");
  });

  it("complete_activity no futuro, em evento ou em data fora da série: erro", async () => {
    const habitId = await novoHabito();
    const itemId = await novaAtividadeDiaria(habitId);
    const futuro = await chamar("complete_activity", { itemId, date: "2026-12-03" });
    expect(futuro).toMatchObject({ erro: true });
    expect(futuro.texto).toContain("RULE_VIOLATION");
    const evento = id(await ok("create_event", { title: "Consulta", date: HOJE, startTime: "09:00" }), "itemId");
    expect((await chamar("complete_activity", { itemId: evento, date: HOJE })).erro).toBe(true);
    expect((await chamar("complete_activity", { itemId, date: "2026-11-01" })).texto).toContain("NOT_FOUND");
  });

  it("check_in fui/não fui em evento; recusa em atividade", async () => {
    const habitId = await novoHabito();
    const evento = id(
      await ok("create_event", { title: "Consulta", date: HOJE, startTime: "09:00", habits: [{ habitId, difficulty: "hard" }] }),
      "itemId",
    );
    expect(await ok("check_in", { itemId: evento, date: HOJE, result: "went" })).toContain("hoje 3/4 pts");
    const naoFui = await ok("check_in", { itemId: evento, date: HOJE, result: "missed" });
    expect(naoFui).toContain("faltou (não fui)");
    expect(naoFui).toContain("hoje 0/4 pts");
    const atividade = await novaAtividadeDiaria(habitId);
    expect((await chamar("check_in", { itemId: atividade, date: HOJE, result: "went" })).erro).toBe(true);
  });

  it("list_agenda: status por dia (feito, faltou, sem registro, pendente) e limite de 62 dias", async () => {
    const habitId = await novoHabito();
    const atividade = await novaAtividadeDiaria(habitId);
    const evento = id(await ok("create_event", { title: "Aula", date: HOJE, startTime: "19:00", repeat: { frequency: "daily" } }), "itemId");
    await ok("complete_activity", { itemId: atividade, date: HOJE });
    relogio.avancarDias(2); // hoje = 2026-12-04

    const texto = await ok("list_agenda", { from: "2026-12-02", to: "2026-12-05" });
    expect(texto).toContain("fuso America/Sao_Paulo");
    expect(texto).toContain("## 2026-12-04 (sex) (hoje)");
    expect(texto).toContain(`atividade "Alongar" · feito por IA · itemId=${atividade} · date=2026-12-02`);
    expect(texto).toContain(`atividade "Alongar" · faltou · itemId=${atividade} · date=2026-12-03`);
    expect(texto).toContain(`evento "Aula" · sem registro · itemId=${evento} · date=2026-12-03`);
    expect(texto).toContain(`evento "Aula" · pendente · itemId=${evento} · date=2026-12-05`);

    const longo = await chamar("list_agenda", { from: "2026-12-01", to: "2027-02-01" });
    expect(longo.erro).toBe(true);
    expect(longo.texto).toContain("máximo é 62");
  });

  it("get_today lista as pendências de ontem", async () => {
    const evento = id(await ok("create_event", { title: "Aula", date: HOJE, startTime: "19:00" }), "itemId");
    relogio.avancarDias(1);
    const texto = await ok("get_today");
    expect(texto).toContain("## Pendências de ontem, 2026-12-02 (qua)");
    expect(texto).toContain(`evento "Aula" · sem registro · itemId=${evento} · date=2026-12-02`);
  });

  it("update_item em série com scope all não mexe no passado e devolve a série nova", async () => {
    const habitId = await novoHabito();
    const itemId = await novaAtividadeDiaria(habitId, "2026-11-29");
    await ok("complete_activity", { itemId, date: "2026-12-01" });

    const texto = await ok("update_item", { itemId, occurrenceDate: HOJE, scope: "all", startTime: "06:00" });
    expect(texto).toContain("Alterado (escopo all)");
    const agenda = await ok("list_agenda", { from: "2026-12-01", to: "2026-12-03" });
    expect(agenda).toMatch(/2026-12-01 \(ter\)\n- sem hora · atividade "Alongar" · feito por IA/);
    expect(agenda).toMatch(/2026-12-02 \(qua\) \(hoje\)\n- 06:00 · atividade "Alongar" · pendente/);
    expect(agenda).toMatch(/2026-12-03 \(qui\)\n- 06:00 · atividade/);
  });

  it("update_item scope this move uma ocorrência; título muda em todas", async () => {
    const habitId = await novoHabito();
    const itemId = await novaAtividadeDiaria(habitId);
    await ok("update_item", { itemId, occurrenceDate: "2026-12-03", scope: "this", date: "2026-12-04" });
    const agenda = await ok("list_agenda", { from: "2026-12-03", to: "2026-12-04" });
    expect(agenda).toContain("date=2026-12-03 (movida para 2026-12-04 (sex))");
    await ok("update_item", { itemId, occurrenceDate: HOJE, scope: "all", title: "Alongar 10 min" });
    expect(await ok("get_today")).toContain('"Alongar 10 min"');
  });

  it("update_item em série sem occurrenceDate: RULE_VIOLATION", async () => {
    const itemId = await novaAtividadeDiaria(await novoHabito());
    const r = await chamar("update_item", { itemId, scope: "all", startTime: "06:00" });
    expect(r.erro).toBe(true);
    expect(r.texto).toContain("RULE_VIOLATION");
  });

  it("delete_item recusa título errado e apaga com o certo", async () => {
    const itemId = id(await ok("create_event", { title: "Dentista", date: HOJE, startTime: "15:00" }), "itemId");
    const errado = await chamar("delete_item", { itemId, title: "Academia" });
    expect(errado.erro).toBe(true);
    expect(errado.texto).toContain("não confere");
    expect(errado.texto).toContain("Nada foi alterado");
    expect(await prisma.itemDeAgenda.count({ where: { id: itemId } })).toBe(1);

    expect(await ok("delete_item", { itemId, title: "  dentista " })).toContain("Apagado");
    expect(await prisma.itemDeAgenda.count({ where: { id: itemId } })).toBe(0);
  });

  it("delete_item scope this cancela só a ocorrência; aceita o título próprio dela", async () => {
    const itemId = await novaAtividadeDiaria(await novoHabito());
    await ok("update_item", { itemId, occurrenceDate: "2026-12-03", scope: "this", title: "Alongar leve" });
    const r = await ok("delete_item", { itemId, title: "Alongar leve", occurrenceDate: "2026-12-03", scope: "this" });
    expect(r).toContain("Cancelada a ocorrência de 2026-12-03 (qui)");
    const agenda = await ok("list_agenda", { from: "2026-12-02", to: "2026-12-04" });
    expect(agenda).not.toContain("2026-12-03 (qui)");
    expect(agenda).toContain("2026-12-04 (sex)");
  });

  it("convert_item troca o tipo; para o mesmo tipo é recusado", async () => {
    const itemId = id(await ok("create_activity", { title: "Ligar", date: HOJE, startTime: "10:00" }), "itemId");
    expect(await ok("convert_item", { itemId, to: "event" })).toContain('evento "Ligar"');
    const r = await chamar("convert_item", { itemId, to: "event" });
    expect(r.erro).toBe(true);
    expect(r.texto).toContain("RULE_VIOLATION");
  });

  it("link_habit e unlink_habit; desvincular o que não está vinculado dá NOT_FOUND", async () => {
    const habitId = await novoHabito();
    const itemId = id(await ok("create_activity", { title: "Ler", date: HOJE }), "itemId");
    expect(await ok("link_habit", { itemId, habitId, difficulty: "hard" })).toContain("difícil, 3 pts");
    expect(await ok("link_habit", { itemId, habitId, difficulty: "easy" })).toContain("fácil, 1 pt");
    expect(await ok("unlink_habit", { itemId, habitId })).toContain("nenhum hábito");
    expect((await chamar("unlink_habit", { itemId, habitId })).texto).toContain("NOT_FOUND");
  });
});

describe("histórico", () => {
  it("get_habit_history geral soma os hábitos; período invertido é recusado", async () => {
    const a = await novoHabito();
    const b = await novoHabito({ name: "Foco" });
    await ok("log_habit", { habitId: a, difficulty: "hard" });
    await ok("log_habit", { habitId: b, difficulty: "easy" });
    const texto = await ok("get_habit_history", { from: "2026-12-01", to: HOJE });
    expect(texto).toContain("Histórico geral");
    expect(texto).toContain("2026-12-02 (qua): 4 pts · ofensiva mantida");
    expect(texto).toContain("Ofensiva atual: 1 dia (2026-12-02 a 2026-12-02), mantida hoje");
    expect((await chamar("get_habit_history", { from: HOJE, to: "2026-12-01" })).erro).toBe(true);
  });
});

describe("batch", () => {
  it("monta hábito, atividade com $N e conclusão, em ordem", async () => {
    const r = await chamar("batch", {
      operations: [
        { tool: "create_habit", args: { name: "Leitura", dailyGoal: 2 } },
        {
          tool: "create_activity",
          args: { title: "Ler 20 páginas", date: HOJE, repeat: { frequency: "weekly", weekdays: ["seg", "qua"] }, habits: [{ habitId: "$0", difficulty: "medium" }] },
        },
        { tool: "complete_activity", args: { itemId: "$1", date: HOJE } },
      ],
    });
    expect(r.erro).toBe(false);
    expect(r.texto).toContain("Lote completo: 3 operações");
    expect(r.texto).toMatch(/0\. create_habit → .*\n1\. create_activity → .*itemId=/);
    expect(await ok("list_habits")).toContain("hoje 2/2 pts, meta batida");
  });

  it("para no primeiro erro e conta o que foi feito", async () => {
    const r = await chamar("batch", {
      operations: [
        { tool: "create_habit", args: { name: "A" } },
        { tool: "log_habit", args: { habitId: "$0", difficulty: "easy", date: "2026-12-10" } },
        { tool: "create_habit", args: { name: "C" } },
      ],
    });
    expect(r.erro).toBe(true);
    expect(r.texto).toContain("Lote parou na operação 1 (log_habit)");
    expect(r.texto).toContain("RULE_VIOLATION");
    expect(r.texto).toContain("Feitas antes dela (continuam valendo): 1 de 3");
    expect(r.texto).toContain("Não rodaram: 1");
    expect(await prisma.habito.count()).toBe(1);
  });

  it("argumento desconhecido ou referência adiante: erro de validação", async () => {
    const r = await chamar("batch", { operations: [{ tool: "create_habit", args: { nome: "A" } }] });
    expect(r.erro).toBe(true);
    expect(r.texto).toContain("VALIDATION_ERROR");
    const adiante = await chamar("batch", { operations: [{ tool: "link_habit", args: { itemId: "$1", habitId: "$0", difficulty: "easy" } }] });
    expect(adiante.texto).toContain("não aponta");
  });

  it("delete_item não entra no lote", async () => {
    const r = await chamar("batch", { operations: [{ tool: "delete_item", args: {} }] });
    expect(r.erro).toBe(true);
  });
});

describe("lembrete", () => {
  it("o campo explica push, só com hora, null junto e atraso; as instructions também", async () => {
    const { tools } = await cliente.listTools();
    for (const nome of ["create_event", "create_activity", "update_item"]) {
      const campo = tools.find((t) => t.name === nome)?.inputSchema.properties?.reminderMinutesBefore as
        | { description?: string }
        | undefined;
      expect(campo?.description).toContain("push no celular do usuário");
      expect(campo?.description).toContain("Só item com hora");
      expect(campo?.description).toContain("~1 min");
    }
    const instrucoes = cliente.getInstructions() ?? "";
    expect(instrucoes).toContain("reminderMinutesBefore null junto");
    expect(instrucoes).toContain("atrasar até ~1 min");
  });

  it("create_event e create_activity gravam o lembrete e a resposta mostra", async () => {
    const evento = await ok("create_event", { title: "Desligar", date: HOJE, startTime: "22:00", reminderMinutesBefore: 10 });
    expect(evento).toContain("22:00–23:00 · lembrete 10 min antes");
    const atividade = await ok("create_activity", { title: "Remédio", date: HOJE, startTime: "20:00", reminderMinutesBefore: 0 });
    expect(atividade).toContain("20:00 · lembrete na hora");
    const sem = await ok("create_activity", { title: "Ler", date: HOJE, startTime: "21:00" });
    expect(sem).not.toContain("lembrete");

    const gravados = await prisma.itemDeAgenda.findMany({ select: { titulo: true, lembreteMinutosAntes: true } });
    expect(Object.fromEntries(gravados.map((g) => [g.titulo, g.lembreteMinutosAntes]))).toEqual({
      Desligar: 10,
      "Remédio": 0,
      Ler: null,
    });
  });

  it("sem hora é recusado e nada é criado; fora de 0–1440 é erro de validação", async () => {
    const r = await chamar("create_activity", { title: "Ler", date: HOJE, reminderMinutesBefore: 10 });
    expect(r.erro).toBe(true);
    expect(r.texto).toContain("RULE_VIOLATION");
    expect(r.texto).toContain("Nada foi alterado");
    const diaInteiro = await chamar("create_event", { title: "Feriado", date: HOJE, reminderMinutesBefore: 0 });
    expect(diaInteiro.texto).toContain("RULE_VIOLATION");
    expect(await prisma.itemDeAgenda.count()).toBe(0);

    const grande = await chamar("create_event", { title: "X", date: HOJE, startTime: "10:00", reminderMinutesBefore: 1441 });
    expect(grande.erro).toBe(true);
    expect(grande.texto).toContain("reminderMinutesBefore");
  });

  it("tirar a hora de item com lembrete exige reminderMinutesBefore null junto", async () => {
    const itemId = id(await ok("create_activity", { title: "Ligar", date: HOJE, startTime: "15:00", reminderMinutesBefore: 5 }), "itemId");
    const r = await chamar("update_item", { itemId, startTime: null });
    expect(r.erro).toBe(true);
    expect(r.texto).toContain("RULE_VIOLATION");
    const texto = await ok("update_item", { itemId, startTime: null, reminderMinutesBefore: null });
    expect(texto).toContain('"Ligar"');
    expect(texto).toContain("sem hora");
    expect(texto).not.toContain("lembrete");
  });

  it("scope this grava só na ocorrência; all muda a série; leituras mostram", async () => {
    const itemId = id(
      await ok("create_activity", { title: "Remédio", date: HOJE, startTime: "20:00", repeat: { frequency: "daily" }, reminderMinutesBefore: 10 }),
      "itemId",
    );
    const so = await ok("update_item", { itemId, occurrenceDate: "2026-12-03", scope: "this", reminderMinutesBefore: 30 });
    expect(so).toContain("Alterado (escopo this)");
    expect(so).toContain("lembrete 10 min antes · todo dia"); // a série segue com 10
    expect(so).toMatch(/Esta ocorrência: 20:00 · atividade "Remédio" · pendente · .*date=2026-12-03 · lembrete 30 min antes/);

    const agenda = await ok("list_agenda", { from: HOJE, to: "2026-12-04" });
    expect(agenda).toMatch(/date=2026-12-02 · lembrete 10 min antes/);
    expect(agenda).toMatch(/date=2026-12-03 · lembrete 30 min antes/);
    expect(agenda).toMatch(/date=2026-12-04 · lembrete 10 min antes/);
    expect(await ok("get_today")).toMatch(/"Remédio" · pendente · itemId=.* · date=2026-12-02 · lembrete 10 min antes/);

    const todas = await ok("update_item", { itemId, occurrenceDate: HOJE, scope: "all", reminderMinutesBefore: 0 });
    expect(todas).toContain("Alterado (escopo all)");
    expect(todas).toContain("lembrete na hora");
    const depois = await ok("list_agenda", { from: HOJE, to: "2026-12-04" });
    expect(depois).toMatch(/date=2026-12-02 · lembrete na hora/);
    expect(depois).toMatch(/date=2026-12-04 · lembrete na hora/);
  });

  it("batch cria com lembrete e edita pelo $N", async () => {
    const r = await chamar("batch", {
      operations: [
        { tool: "create_event", args: { title: "Reunião", date: "2026-12-03", startTime: "09:00", reminderMinutesBefore: 15 } },
        { tool: "update_item", args: { itemId: "$0", reminderMinutesBefore: 60 } },
        { tool: "create_activity", args: { title: "Sem hora", date: "2026-12-03", reminderMinutesBefore: 5 } },
      ],
    });
    expect(r.erro).toBe(true);
    expect(r.texto).toMatch(/0\. create_event → .*lembrete 15 min antes/);
    expect(r.texto).toMatch(/1\. update_item → .*lembrete 60 min antes/);
    expect(r.texto).toContain("Lote parou na operação 2 (create_activity)");
    expect(r.texto).toContain("RULE_VIOLATION");
    expect(await ok("list_agenda", { from: "2026-12-03", to: "2026-12-03" })).toContain("lembrete 60 min antes");
  });
});
