import { describe, expect, it } from "vitest";
import {
  datasDaSerie,
  type Excecao,
  expandirOcorrencias,
  type ItemDeAgenda,
  type PlanoDeEdicao,
  planejarEdicao,
  type RegraDeRecorrencia,
} from "../../src/dominio/agenda/index.js";
import { type DataCivil, dataLocal, instanteLocal, somarDias } from "../../src/dominio/datas/index.js";
import {
  ATRASO_MAXIMO_MS,
  type ItemComLembrete,
  janelaDaVolta,
  type LembreteDevido,
  lembretesQueVencem,
  textoDoLembrete,
} from "../../src/dominio/notificacoes/lembretes.js";
import { ErroDeDominio } from "../../src/lib/erros.js";
import { excecao, item } from "./apoio.js";
import { aleatorio, regraAleatoria } from "./gerador.js";

/**
 * Lembretes por item (decisão 2026-12-04): a regra pura "quais vencem entre A e B" e o
 * campo no escopo das edições. Propriedades com semente fixa (`QA_SEMENTE` troca).
 */

const SP = "America/Sao_Paulo";
const NY = "America/New_York";
const FUSOS = [SP, NY, "Europe/London", "Australia/Lord_Howe", "Asia/Kolkata", "Pacific/Chatham"];
const MIN = 60_000;
const diaria: RegraDeRecorrencia = { frequencia: "diaria", intervalo: 1, fim: { tipo: "nunca" } };

const com = (i: ItemDeAgenda, excecoes: Excecao[] = [], registradas: DataCivil[] = []): ItemComLembrete => ({
  item: i,
  excecoes,
  registradas: new Set(registradas),
});
const chave = (l: LembreteDevido) => `${l.itemId}|${l.dataOriginal}|${l.disparo.toISOString()}`;
const t = (iso: string) => new Date(iso);

/** Varre `(de, ate]` em janelas seguidas de `passo` (a última pode ser menor). */
function varrer(itens: ItemComLembrete[], fuso: string, de: Date, ate: Date, passos: number[]): LembreteDevido[] {
  const todos: LembreteDevido[] = [];
  let a = de.getTime();
  let i = 0;
  while (a < ate.getTime()) {
    const b = Math.min(ate.getTime(), a + passos[i++ % passos.length]!);
    todos.push(...lembretesQueVencem(itens, fuso, new Date(a), new Date(b)));
    a = b;
  }
  return todos;
}

/* -------------------------------------------------------------- casos */

describe("lembretesQueVencem", () => {
  const aula = item({ id: "aula", recorrencia: diaria, lembreteMinutosAntes: 10 }); // 08:00 desde 01/12

  it("série diária: dispara uma vez por dia, varrendo de minuto em minuto", () => {
    const de = t("2026-12-01T00:00:00Z");
    const ate = t("2026-12-08T00:00:00Z");
    const todos = varrer([com(aula)], SP, de, ate, [MIN]);
    expect(todos.map((l) => l.dataOriginal)).toEqual(
      Array.from({ length: 7 }, (_, i) => somarDias("2026-12-01", i)),
    );
    // 08:00 em São Paulo (UTC−3) − 10 min = 10:50Z.
    expect(todos[0]!.disparo.toISOString()).toBe("2026-12-01T10:50:00.000Z");
    expect(new Set(todos.map(chave)).size).toBe(7);
  });

  it("janela aberta no início e fechada no fim: o disparo exato entra uma vez só", () => {
    const disparo = t("2026-12-01T10:50:00Z");
    expect(lembretesQueVencem([com(aula)], SP, new Date(disparo.getTime() - MIN), disparo)).toHaveLength(1);
    expect(lembretesQueVencem([com(aula)], SP, disparo, new Date(disparo.getTime() + MIN))).toHaveLength(0);
  });

  it("atividade com hora avisa; sem hora, nunca", () => {
    const comHora = item({ id: "a1", tipo: "atividade", duracaoMinutos: null, horaInicio: 9 * 60, lembreteMinutosAntes: 0 });
    const semHora = item({ id: "a2", tipo: "atividade", duracaoMinutos: null, horaInicio: null });
    const r = lembretesQueVencem([com(comHora), com(semHora)], SP, t("2026-12-01T00:00:00Z"), t("2026-12-02T00:00:00Z"));
    expect(r.map((l) => [l.itemId, l.disparo.toISOString()])).toEqual([["a1", "2026-12-01T12:00:00.000Z"]]);
  });

  it("exceção movida avisa na hora nova (com a data original); cancelada e registrada, não", () => {
    const excecoes = [
      excecao({ dataOriginal: "2026-12-02", cancelada: true }),
      excecao({ dataOriginal: "2026-12-03", movida: { data: "2026-12-05", horaInicio: 15 * 60, duracaoMinutos: 60 } }),
    ];
    const r = varrer([com(aula, excecoes, ["2026-12-04"])], SP, t("2026-12-01T00:00:00Z"), t("2026-12-06T00:00:00Z"), [
      5 * MIN,
    ]);
    expect(r.map((l) => [l.dataOriginal, l.data, l.disparo.toISOString()])).toEqual([
      ["2026-12-01", "2026-12-01", "2026-12-01T10:50:00.000Z"],
      // 03/12 foi para 05/12 15:00: avisa 14:50 local (17:50Z), antes da de 05/12 nada muda.
      ["2026-12-05", "2026-12-05", "2026-12-05T10:50:00.000Z"],
      ["2026-12-03", "2026-12-05", "2026-12-05T17:50:00.000Z"],
    ]);
  });

  it("movida para sem hora não avisa; movida para trás no tempo avisa no dia novo", () => {
    const excecoes = [
      excecao({ dataOriginal: "2026-12-02", movida: { data: "2026-12-02", horaInicio: null, duracaoMinutos: null } }),
      excecao({ dataOriginal: "2026-12-10", movida: { data: "2026-12-02", horaInicio: 20 * 60, duracaoMinutos: 30 } }),
    ];
    const r = lembretesQueVencem([com(aula, excecoes)], SP, t("2026-12-02T00:00:00Z"), t("2026-12-03T03:00:00Z"));
    expect(r.map((l) => [l.dataOriginal, l.disparo.toISOString()])).toEqual([["2026-12-10", "2026-12-02T22:50:00.000Z"]]);
  });

  it("lembrete próprio da ocorrência: substitui o da série, e nulo cala só ela", () => {
    const semLembrete = item({ id: "s", recorrencia: diaria });
    const excecoes = [
      excecao({ dataOriginal: "2026-12-01", lembrete: { minutos: 30 } }),
      excecao({ dataOriginal: "2026-12-02", lembrete: { minutos: null } }),
    ];
    const de = t("2026-12-01T00:00:00Z");
    const ate = t("2026-12-04T00:00:00Z");
    // Série sem lembrete: só a ocorrência com lembrete próprio avisa.
    expect(lembretesQueVencem([com(semLembrete, excecoes)], SP, de, ate).map((l) => l.disparo.toISOString())).toEqual([
      "2026-12-01T10:30:00.000Z",
    ]);
    // Série com 10 min: 01/12 com 30, 02/12 calada, 03/12 com 10.
    expect(lembretesQueVencem([com(aula, excecoes)], SP, de, ate).map((l) => [l.dataOriginal, l.minutosAntes])).toEqual([
      ["2026-12-01", 30],
      ["2026-12-03", 10],
    ]);
  });

  it("lembrete de 1440 min de um evento de amanhã cedo entra na janela de hoje", () => {
    const cedo = item({ id: "c", data: "2026-12-02", horaInicio: 30, lembreteMinutosAntes: 1440 });
    const r = lembretesQueVencem([com(cedo)], SP, t("2026-12-01T03:00:00Z"), t("2026-12-01T03:31:00Z"));
    expect(r.map((l) => l.disparo.toISOString())).toEqual(["2026-12-01T03:30:00.000Z"]);
  });

  it("horário de verão (Nova York): 02:30 no pulo vira 03:30; 01:30 repetida avisa uma vez", () => {
    const madrugada = item({ id: "m", data: "2026-03-07", horaInicio: 150, recorrencia: diaria, lembreteMinutosAntes: 10 });
    const pulo = varrer([com(madrugada)], NY, t("2026-03-08T00:00:00Z"), t("2026-03-09T00:00:00Z"), [MIN]);
    // 02:30 não existe em 08/03: vale 03:30 EDT (07:30Z); aviso 07:20Z.
    expect(pulo.map((l) => l.disparo.toISOString())).toEqual(["2026-03-08T07:20:00.000Z"]);
    expect(textoDoLembrete(pulo[0]!, pulo[0]!.disparo, NY).corpo).toBe("Começa em 10 min · 03:30");

    const repetida = item({ id: "r", data: "2026-10-31", horaInicio: 90, recorrencia: diaria, lembreteMinutosAntes: 10 });
    const volta = varrer([com(repetida)], NY, t("2026-11-01T00:00:00Z"), t("2026-11-02T00:00:00Z"), [MIN, 7 * MIN]);
    // 01:30 acontece duas vezes em 01/11: vale a primeira (EDT, 05:30Z).
    expect(volta.map((l) => l.disparo.toISOString())).toEqual(["2026-11-01T05:20:00.000Z"]);
  });
});

describe("janela da volta e texto", () => {
  const agora = t("2026-12-01T12:00:00Z");

  it("desde a última volta, com no máximo 10 min de atraso; a primeira recupera 10 min", () => {
    expect(janelaDaVolta(null, agora).de.toISOString()).toBe("2026-12-01T11:50:00.000Z");
    expect(janelaDaVolta(t("2026-12-01T11:59:00Z"), agora).de.toISOString()).toBe("2026-12-01T11:59:00.000Z");
    expect(janelaDaVolta(t("2026-12-01T11:00:00Z"), agora).de.getTime()).toBe(agora.getTime() - ATRASO_MAXIMO_MS);
  });

  it("corpo: N min pedidos, o que falta se atrasou, e 'Agora' na hora ou depois", () => {
    const l: LembreteDevido = {
      itemId: "x",
      dataOriginal: "2026-12-01",
      data: "2026-12-01",
      titulo: "Desligar",
      inicio: t("2026-12-01T12:10:00Z"),
      disparo: t("2026-12-01T12:00:00Z"),
      minutosAntes: 10,
    };
    expect(textoDoLembrete(l, t("2026-12-01T12:00:30Z"), SP)).toEqual({ titulo: "Desligar", corpo: "Começa em 10 min · 09:10" });
    expect(textoDoLembrete(l, t("2026-12-01T12:06:00Z"), SP).corpo).toBe("Começa em 4 min · 09:10");
    expect(textoDoLembrete(l, t("2026-12-01T12:10:20Z"), SP).corpo).toBe("Agora · 09:10");
    expect(textoDoLembrete({ ...l, minutosAntes: 0, disparo: l.inicio }, l.inicio, SP).corpo).toBe("Agora · 09:10");
  });
});

/* -------------------------------------------------------- propriedades */

const OPCOES_DE_LEMBRETE = [0, 5, 10, 15, 30, 60, 1440];

/** Item sorteado (único ou série), com lembrete coerente com a hora, exceções e registros. */
function sortear(r: ReturnType<typeof aleatorio>, id: string): { i: ItemComLembrete; datas: DataCivil[] } {
  const serie = r.proximo() < 0.8;
  const { inicio, regra } = regraAleatoria(r);
  const evento = r.proximo() < 0.6;
  const horaInicio = r.proximo() < 0.15 ? null : r.escolher([0, 30, 90, 150, 420, 480, 1200, 1430, r.int(0, 1439)]);
  const lembrete = horaInicio === null || r.proximo() < 0.2 ? null : r.proximo() < 0.15 ? r.int(0, 1440) : r.escolher(OPCOES_DE_LEMBRETE);
  const base = item({
    id,
    tipo: evento ? "evento" : "atividade",
    data: inicio,
    horaInicio,
    duracaoMinutos: evento && horaInicio !== null ? r.int(1, 600) : null,
    recorrencia: serie ? regra : null,
    lembreteMinutosAntes: lembrete,
  });
  const datas = serie ? datasDaSerie(inicio, regra, { ate: somarDias(inicio, 60) }).slice(0, 25) : [inicio];
  const excecoes: Excecao[] = [];
  const registradas: DataCivil[] = [];
  for (const d of datas) {
    const x = r.proximo();
    if (serie && x < 0.12) excecoes.push(excecao({ dataOriginal: d, cancelada: true }));
    else if (serie && x < 0.3) {
      const hora = r.proximo() < 0.2 ? null : r.int(0, 1439);
      const propio = r.proximo() < 0.5;
      excecoes.push(
        excecao({
          dataOriginal: d,
          movida: { data: somarDias(d, r.int(-3, 3)), horaInicio: hora, duracaoMinutos: evento && hora !== null ? r.int(1, 300) : null },
          lembrete: propio && hora !== null ? { minutos: r.proximo() < 0.3 ? null : r.escolher(OPCOES_DE_LEMBRETE) } : null,
        }),
      );
    } else if (serie && x < 0.4 && horaInicio !== null) {
      excecoes.push(excecao({ dataOriginal: d, lembrete: { minutos: r.proximo() < 0.3 ? null : r.escolher(OPCOES_DE_LEMBRETE) } }));
    }
    if (r.proximo() < 0.15) registradas.push(d);
  }
  return { i: com(base, excecoes, registradas), datas: datas.length > 0 ? datas : [inicio] };
}

/**
 * Oráculo: expande um período bem mais largo que a janela e filtra pela definição
 * (lembrete próprio, senão o da série; só com hora; sem registro; disparo em (de, ate]).
 */
function oraculo(itens: ItemComLembrete[], fuso: string, de: Date, ate: Date): string[] {
  const esperado: string[] = [];
  for (const { item: it, excecoes, registradas } of itens) {
    const desde = somarDias(dataLocal(de, fuso), -5);
    const atéDia = somarDias(dataLocal(ate, fuso), 5);
    for (const o of expandirOcorrencias(it, excecoes, desde, atéDia, fuso)) {
      if (o.horaInicio === null || registradas.has(o.dataOriginal)) continue;
      const e = excecoes.find((x) => x.dataOriginal === o.dataOriginal);
      const minutos = e?.lembrete ? e.lembrete.minutos : it.lembreteMinutosAntes;
      if (minutos === null) continue;
      const disparo = o.inicio.getTime() - minutos * MIN;
      if (disparo > de.getTime() && disparo <= ate.getTime()) {
        esperado.push(`${o.itemId}|${o.dataOriginal}|${new Date(disparo).toISOString()}`);
      }
    }
  }
  return esperado.sort();
}

describe("propriedades dos lembretes", () => {
  it("bate com o oráculo e cada lembrete sai uma vez só, qualquer que seja o corte das janelas", () => {
    const r = aleatorio(20261204);
    let total = 0;
    for (let caso = 0; caso < 300; caso++) {
      const fuso = r.escolher(FUSOS);
      const sorteados = Array.from({ length: r.int(1, 3) }, (_, k) => sortear(r, `item-${k}`));
      const itens = sorteados.map((s) => s.i);
      // Perto do disparo de uma ocorrência de verdade (senão a janela cai no vazio).
      const alvo = r.escolher(sorteados);
      const ancora = r.escolher(alvo.datas);
      const disparo =
        instanteLocal(ancora, alvo.i.item.horaInicio ?? 0, fuso).getTime() - (alvo.i.item.lembreteMinutosAntes ?? 0) * MIN;
      const de = new Date(disparo - r.int(1, 18 * 60) * MIN);
      const ate = new Date(de.getTime() + r.int(1, 1440) * MIN);

      const deUmaVez = lembretesQueVencem(itens, fuso, de, ate);
      const esperado = oraculo(itens, fuso, de, ate);
      expect(deUmaVez.map(chave).sort(), `caso ${caso} (${fuso})`).toEqual(esperado);

      // Cortes irregulares, no máximo ~80 janelas por caso.
      const minimo = Math.ceil((ate.getTime() - de.getTime()) / 80);
      const passos = Array.from({ length: r.int(1, 4) }, () =>
        Math.max(minimo, r.escolher([MIN, 59_000, 61_000, 10 * MIN, r.int(1, 600) * 1000])),
      );
      const varrido = varrer(itens, fuso, de, ate, passos).map(chave);
      expect(varrido.length, `caso ${caso}: repetiu em janelas`).toBe(new Set(varrido).size);
      expect(varrido.sort(), `caso ${caso}: janelas ≠ janela única`).toEqual(esperado);

      for (const l of deUmaVez) {
        const { excecoes, registradas } = itens.find((x) => x.item.id === l.itemId)!;
        expect(registradas.has(l.dataOriginal)).toBe(false);
        expect(excecoes.some((e) => e.dataOriginal === l.dataOriginal && e.cancelada)).toBe(false);
        expect(l.inicio.getTime() - l.disparo.getTime()).toBe(l.minutosAntes * MIN);
      }
      total += esperado.length;
    }
    // O sorteio precisa produzir lembretes de verdade, senão a propriedade passa no vazio.
    expect(total).toBeGreaterThan(60);
  });
});

/* ---------------------------------------------------- campo no escopo */

function so<A extends PlanoDeEdicao["acao"]>(plano: PlanoDeEdicao, acao: A) {
  expect(plano.acao).toBe(acao);
  return plano as Extract<PlanoDeEdicao, { acao: A }>;
}

function erro(fn: () => unknown): ErroDeDominio {
  try {
    fn();
  } catch (e) {
    if (e instanceof ErroDeDominio) return e;
    throw e;
  }
  throw new Error("não lançou");
}

describe("lembrete nas edições com escopo", () => {
  const HOJE = "2026-11-30";
  const serie = item({ recorrencia: diaria }); // todo dia 08:00, desde 01/12, sem lembrete
  const semHora = item({ tipo: "atividade", duracaoMinutos: null, horaInicio: null, recorrencia: diaria });

  it("item único: grava; sem hora é recusado; tirar a hora exige tirar o lembrete", () => {
    const unico = item({ recorrencia: null });
    expect(so(planejarEdicao(unico, [], [], { escopo: "esta" }, { lembreteMinutosAntes: 15 }, HOJE), "atualizarItem").item.lembreteMinutosAntes).toBe(15);
    const sem = item({ tipo: "atividade", duracaoMinutos: null, horaInicio: null });
    expect(erro(() => planejarEdicao(sem, [], [], { escopo: "esta" }, { lembreteMinutosAntes: 5 }, HOJE)).code).toBe("RULE_VIOLATION");
    const comLembrete = item({ lembreteMinutosAntes: 10 });
    expect(erro(() => planejarEdicao(comLembrete, [], [], { escopo: "esta" }, { horaInicio: null }, HOJE)).message).toMatch(/Lembrete só vale/);
    const ok = so(planejarEdicao(comLembrete, [], [], { escopo: "esta" }, { horaInicio: null, lembreteMinutosAntes: null }, HOJE), "atualizarItem");
    expect(ok.item).toMatchObject({ horaInicio: null, lembreteMinutosAntes: null });
  });

  it("só esta: vira lembrete próprio; igual ao da série não grava nada", () => {
    const plano = so(planejarEdicao(serie, [], [], { escopo: "esta", dataOcorrencia: "2026-12-03" }, { lembreteMinutosAntes: 30 }, HOJE), "gravarExcecao");
    expect(plano.excecao).toEqual(excecao({ dataOriginal: "2026-12-03", lembrete: { minutos: 30 } }));
    expect(planejarEdicao(serie, [], [], { escopo: "esta", dataOcorrencia: "2026-12-03" }, { lembreteMinutosAntes: null }, HOJE).acao).toBe("nada");
    // Desfazer o próprio (voltar ao da série) remove a exceção.
    const desfeito = planejarEdicao(serie, [plano.excecao], [], { escopo: "esta", dataOcorrencia: "2026-12-03" }, { lembreteMinutosAntes: null }, HOJE);
    expect(desfeito.acao).toBe("removerExcecao");
  });

  it("só esta: ocorrência sem hora não leva lembrete (nem o herdado); calar só ela vale", () => {
    const comLembrete = item({ recorrencia: diaria, lembreteMinutosAntes: 10 });
    const pedido = { escopo: "esta" as const, dataOcorrencia: "2026-12-03" };
    expect(erro(() => planejarEdicao(comLembrete, [], [], pedido, { horaInicio: null }, HOJE)).code).toBe("RULE_VIOLATION");
    const plano = so(planejarEdicao(comLembrete, [], [], pedido, { horaInicio: null, lembreteMinutosAntes: null }, HOJE), "gravarExcecao");
    expect(plano.excecao.lembrete).toEqual({ minutos: null });
    expect(erro(() => planejarEdicao(semHora, [], [], pedido, { lembreteMinutosAntes: 5 }, HOJE)).code).toBe("RULE_VIOLATION");
    // Com hora só nesta ocorrência, o lembrete próprio vale.
    const movida = so(planejarEdicao(semHora, [], [], pedido, { horaInicio: 600, lembreteMinutosAntes: 5 }, HOJE), "gravarExcecao");
    expect(movida.excecao).toMatchObject({ movida: { horaInicio: 600 }, lembrete: { minutos: 5 } });
  });

  it("todas: muda a série sem dividir; o lembrete próprio das outras fica, o da escolhida sai", () => {
    const proprias = [
      excecao({ dataOriginal: "2026-12-02", lembrete: { minutos: 60 } }),
      excecao({ dataOriginal: "2026-12-04", lembrete: { minutos: 5 } }),
    ];
    const plano = so(
      planejarEdicao(serie, proprias, [], { escopo: "todas", dataOcorrencia: "2026-12-04" }, { lembreteMinutosAntes: 15 }, HOJE),
      "atualizarItem",
    );
    expect(plano.item.lembreteMinutosAntes).toBe(15);
    expect(plano.excecoesRemovidas).toEqual(["2026-12-04"]);
    expect(plano.excecoesGravadas).toEqual([]);
  });

  it("esta e as seguintes: divide na escolhida, como o título", () => {
    const plano = so(
      planejarEdicao(serie, [], [], { escopo: "seguintes", dataOcorrencia: "2026-12-05" }, { lembreteMinutosAntes: 10 }, HOJE),
      "dividirSerie",
    );
    expect(plano.original).toMatchObject({ lembreteMinutosAntes: null, recorrencia: { fim: { tipo: "ate", data: "2026-12-04" } } });
    expect(plano.nova).toMatchObject({ data: "2026-12-05", lembreteMinutosAntes: 10 });
  });

  it("todas, ganhando hora e lembrete: o passado sem hora fica sem lembrete, a parte nova leva", () => {
    const passado = "2026-12-10"; // hoje: a série (sem hora) começou em 01/12
    const plano = so(
      planejarEdicao(semHora, [], [], { escopo: "todas", dataOcorrencia: "2026-12-12" }, { horaInicio: 7 * 60, lembreteMinutosAntes: 15 }, passado),
      "dividirSerie",
    );
    expect(plano.original).toMatchObject({ horaInicio: null, lembreteMinutosAntes: null });
    expect(plano.nova).toMatchObject({ data: passado, horaInicio: 420, lembreteMinutosAntes: 15 });
  });

  it("todas, tirando a hora de série com lembrete: recusa sem tirar o lembrete junto", () => {
    const comLembrete = item({ recorrencia: diaria, lembreteMinutosAntes: 10 });
    const pedido = { escopo: "todas" as const, dataOcorrencia: "2026-12-12" };
    expect(erro(() => planejarEdicao(comLembrete, [], [], pedido, { horaInicio: null }, "2026-12-10")).code).toBe("RULE_VIOLATION");
    const plano = so(planejarEdicao(comLembrete, [], [], pedido, { horaInicio: null, lembreteMinutosAntes: null }, "2026-12-10"), "dividirSerie");
    // O passado continua com hora; o lembrete muda em todas, como o título.
    expect(plano.original).toMatchObject({ horaInicio: 480, lembreteMinutosAntes: null });
    expect(plano.nova).toMatchObject({ horaInicio: null, lembreteMinutosAntes: null });
  });
});
