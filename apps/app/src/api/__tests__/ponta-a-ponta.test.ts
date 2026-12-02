import type { Item } from "@/dados/tipos";
import { estadoDoItem, estadoInicial, pedidoDeCriacao, pedidoDeEdicao } from "@/formularios/item";
import { regraDoAtalho } from "@/formularios/repeticao";
import { diaDaSemana, mesDe, somarDias } from "@/lib/datas";

import { cliente } from "../cliente";
import { textoDoErro } from "../erros";
import { apiRemota as api } from "../remota";

/**
 * Ponta a ponta contra a API LOCAL, com fetch real (só roda com `LIFELOGS_API_E2E`, ex.:
 * `LIFELOGS_API_E2E=http://127.0.0.1:3340 npx jest ponta-a-ponta`). Precisa do banco de dev
 * SEM conta (cria a conta única). Depois, apague a conta: `DELETE FROM usuarios WHERE email = ...`.
 * Percorre o que as telas fazem: cadastro → hábito → atividade diária vinculada e evento
 * semanal → Hoje → concluir e Fui → pontos/ofensiva → desfazer → Agenda do mês → editar a
 * série "esta e as seguintes" → excluir.
 */
jest.mock("@/api/cliente", () => {
  const real = jest.requireActual("@/api/cliente");
  const { fetchNode } = jest.requireActual("./fetchNode");
  const { armazenamentoEmMemoria } = jest.requireActual("@/api/armazenamento");
  return {
    ...real,
    cliente: real.criarCliente({
      baseUrl: process.env.LIFELOGS_API_E2E,
      fetch: fetchNode,
      armazenamento: armazenamentoEmMemoria(),
    }),
  };
});

const URL_E2E = process.env.LIFELOGS_API_E2E;
export const EMAIL_E2E = "e2e-front@lifelogs.test";
const descrever = URL_E2E ? describe : describe.skip;

descrever("app ↔ API local (ponta a ponta)", () => {
  jest.setTimeout(20_000);
  let hoje = "";
  let amanha = "";
  let habitoId = "";
  let atividade: Item;
  let evento: Item;

  const doDia = async (data: string, titulo: string) =>
    (await api.carregarDia(data)).itens.find((i) => i.titulo === titulo);

  it("1. cadastro (banco de dev sem conta)", async () => {
    expect(await cliente.status()).toEqual({ needsSignup: true });
    const u = await cliente.cadastrar({
      email: EMAIL_E2E,
      password: "senha-de-teste-e2e",
      name: "Teste E2E",
      timezone: "America/Sao_Paulo",
      deviceName: "jest",
    });
    expect(u.email).toBe(EMAIL_E2E);
    // conta nova: Hoje vazio ("Seu dia está livre")
    const d = await api.carregarHoje("2000-01-01");
    hoje = d.hoje;
    amanha = somarDias(hoje, 1);
    expect(d.itens).toEqual([]);
    expect(d.habitos).toEqual([]);
  });

  it("2. criar hábito (sem notifyStreakAtRisk, que o schema da API não tem)", async () => {
    const { id } = await api.criarHabito({
      name: "Inglês E2E",
      icon: "polvo",
      color: "azul",
      activeWeekdays: [0, 1, 2, 3, 4, 5, 6],
      dailyGoal: 4,
    });
    habitoId = id;
    const d = await api.carregarHoje(hoje);
    expect(d.habitos.map((h) => h.nome)).toEqual(["Inglês E2E"]);
    expect(d.habitos[0]).toMatchObject({ meta: 4, pontosHoje: 0, bateuMeta: false, ofensiva: { dias: 0 } });
  });

  it("3. criar atividade diária vinculada e evento semanal pelo pedido do formulário", async () => {
    const base = estadoInicial({ data: hoje, agoraMinutos: 0 });
    await api.criarItem(
      pedidoDeCriacao({
        ...base,
        titulo: "Duolingo E2E",
        regra: regraDoAtalho("diario", hoje),
        vinculos: [{ habitoId, dificuldade: "media" }],
      }),
    );
    await api.criarItem(
      pedidoDeCriacao({
        ...estadoInicial({ data: hoje, agoraMinutos: 0, tipo: "evento" }),
        titulo: "Academia E2E",
        inicio: "06:00",
        fim: "07:00",
        regra: regraDoAtalho("semanal", hoje),
        vinculos: [{ habitoId, dificuldade: "dificil" }],
      }),
    );
  });

  it("4. Hoje mostra os dois, com a chave da ocorrência vinda da API", async () => {
    const d = await api.carregarHoje(hoje);
    expect(d.itens.map((i) => i.titulo).sort()).toEqual(["Academia E2E", "Duolingo E2E"]);
    atividade = d.itens.find((i) => i.tipo === "atividade")!;
    evento = d.itens.find((i) => i.tipo === "evento")!;
    expect(atividade).toMatchObject({ serie: true, dataOriginal: hoje, chave: `${atividade.id}:${hoje}` });
    expect(atividade.vinculos).toEqual([{ habitoId, dificuldade: "media", pontos: 2 }]);
    expect(evento.regra).toMatchObject({ frequencia: "semanal", diasDaSemana: [diaDaSemana(hoje)] });
  });

  it("5. concluir e Fui: pontos, meta e ofensiva vêm do servidor", async () => {
    const r1 = await api.registrar(atividade.id, atividade.dataOriginal, "concluida");
    expect(r1.item.status).toBe("concluida");
    expect(r1.habitos[0]).toMatchObject({ pontosHoje: 2, bateuMeta: false, ofensiva: { mantidaHoje: true, dias: 1 } });
    const r2 = await api.registrar(evento.id, evento.dataOriginal, "fui");
    expect(r2.item.status).toBe("fui");
    expect(r2.habitos[0]).toMatchObject({ pontosHoje: 5, bateuMeta: true });

    const d = await api.carregarHoje(hoje);
    expect(d.geral.ofensiva).toMatchObject({ dias: 1, mantidaHoje: true });
    expect(d.geral.bateuMeta).toBe(true);
    expect(d.geral.resumo).toMatchObject({ progresso: 1, ativos: 1, comOfensiva: 1, comMeta: 1 });
    expect(d.carregadoEm).toEqual(expect.any(Number));
  });

  it("6. desfazer o Fui e um avulso com descrição", async () => {
    const r = await api.registrar(evento.id, evento.dataOriginal, "pendente");
    expect(r.item.status).toBe("pendente");
    expect(r.habitos[0]).toMatchObject({ pontosHoje: 2, bateuMeta: false, ofensiva: { mantidaHoje: true } });

    const a = await api.registrarAvulso(habitoId, "facil");
    expect(a.habito.pontosHoje).toBe(3);
    await api.descreverAvulso(habitoId, a.id, "corri 30 min");
    const desfeito = await api.desfazerAvulso(habitoId, a.id);
    expect(desfeito.habito.pontosHoje).toBe(2);
  });

  it("7. Agenda: marcadores do mês e calendários de ofensiva", async () => {
    const marcadores = await api.carregarMes(mesDe(hoje));
    expect(marcadores[hoje]).toBe("temItens");
    if (mesDe(amanha) === mesDe(hoje)) expect(marcadores[amanha]).toBe("temItens");
    const cal = await api.carregarCalendario(habitoId, mesDe(hoje));
    expect(cal.dias.find((x) => x.data === hoje)).toMatchObject({ estado: "ofensivaMantida", pontos: 2 });
    expect(cal.ofensiva).toMatchObject({ dias: 1, recorde: true });
    const geral = await api.carregarCalendario(null, mesDe(hoje));
    expect(geral.recordes.maiorOfensiva).toBe(1);
    expect(await api.carregarVinculos(habitoId)).toHaveLength(2);
  });

  it("8. editar a série 'esta e as seguintes' a partir de amanhã", async () => {
    const deAmanha = (await doDia(amanha, "Duolingo E2E"))!;
    expect(deAmanha.dataOriginal).toBe(amanha);
    const inicial = estadoDoItem(deAmanha, deAmanha.data, 0);
    const edicao = pedidoDeEdicao(
      { ...inicial, titulo: "Duolingo E2E 2", vinculos: [{ habitoId, dificuldade: "dificil" }] },
      inicial,
      { data: deAmanha.data, dataOriginal: deAmanha.dataOriginal, serie: true },
      "following",
    );
    expect(edicao.pedido).toEqual({ title: "Duolingo E2E 2", scope: "following", occurrenceDate: amanha });
    const r = await api.editarItem(deAmanha.id, edicao);
    expect(r.avisos).toEqual([]);

    // hoje fica como estava; amanhã em diante, título e dificuldade novos (na série nova)
    expect(await doDia(hoje, "Duolingo E2E")).toBeTruthy();
    const novo = (await doDia(amanha, "Duolingo E2E 2"))!;
    expect(novo.id).not.toBe(deAmanha.id);
    expect(novo.vinculos).toEqual([{ habitoId, dificuldade: "dificil", pontos: 3 }]);
    expect((await doDia(hoje, "Duolingo E2E"))!.vinculos[0]!.dificuldade).toBe("media");
  });

  it("9. regra violada: a mensagem do servidor vai para o toast", async () => {
    const novo = (await doDia(amanha, "Duolingo E2E 2"))!;
    const erro = await api.registrar(novo.id, novo.dataOriginal, "concluida").catch((e: unknown) => e);
    expect(erro).toMatchObject({ status: 422, code: "RULE_VIOLATION" });
    expect(textoDoErro(erro)).toBe((erro as Error).message);
    expect(textoDoErro(erro)).not.toMatch(/Não foi possível/);
  });

  it("10. excluir: só esta, depois as séries inteiras", async () => {
    const novo = (await doDia(amanha, "Duolingo E2E 2"))!;
    await api.excluirItem(novo.id, "this", novo.dataOriginal);
    expect(await doDia(amanha, "Duolingo E2E 2")).toBeUndefined();
    expect(await doDia(somarDias(hoje, 2), "Duolingo E2E 2")).toBeTruthy();

    await api.excluirItem(novo.id, "all");
    await api.excluirItem(atividade.id, "all");
    await api.excluirItem(evento.id, "all");
    const d = await api.carregarHoje(hoje);
    expect(d.itens).toEqual([]);
    // os pontos ganhos ficam no histórico
    expect(d.habitos[0]?.pontosHoje).toBe(2);
  });

  it("11. arquivar o hábito", async () => {
    await api.arquivarHabito(habitoId);
    expect(await api.contarArquivados()).toBe(1);
    expect((await api.carregarHoje(hoje)).habitos).toEqual([]);
  });
});
