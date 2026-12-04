import { describe, expect, it } from "vitest";
import {
  type Excecao,
  expandirOcorrencias,
  type PlanoDeEdicao,
  planejarEdicao,
  planejarExclusao,
  type RegraDeRecorrencia,
  type RegistroDeOcorrencia,
} from "../../src/dominio/agenda/index.js";
import { ErroDeDominio } from "../../src/lib/erros.js";
import { excecao, item } from "./apoio.js";

const SP = "America/Sao_Paulo";
/** Hoje, para as edições: a série de teste começa amanhã (todas as ocorrências são futuras). */
const HOJE = "2026-11-30";
const diaria: RegraDeRecorrencia = { frequencia: "diaria", intervalo: 1, fim: { tipo: "nunca" } };
const serie = item({ recorrencia: diaria }); // todo dia, 08:00–09:00, desde 01/12
const reg = (dataOcorrencia: string): RegistroDeOcorrencia => ({ dataOcorrencia, resultado: "fui" });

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

describe("editar só esta", () => {
  it("mover vira exceção, e os pontos já ganhos vão para o dia novo", () => {
    const plano = so(
      planejarEdicao(serie, [], [reg("2026-12-03")], { escopo: "esta", dataOcorrencia: "2026-12-03" }, {
        data: "2026-12-05",
        horaInicio: 600,
      }, "2026-12-06"),
      "gravarExcecao",
    );
    expect(plano.excecao).toEqual({
      dataOriginal: "2026-12-03",
      cancelada: false,
      movida: { data: "2026-12-05", horaInicio: 600, duracaoMinutos: 60 },
      titulo: null,
      descricao: null,
      lembrete: null,
    });
    expect(plano.registros).toEqual([
      { acao: "redatarPontos", dataOcorrencia: "2026-12-03", dataDosPontos: "2026-12-05" },
    ]);
  });

  it("recusa levar ocorrência registrada para o futuro (achado 4 do qa); sem registro, pode", () => {
    const pedido = { escopo: "esta" as const, dataOcorrencia: "2026-12-03" };
    const e = erro(() => planejarEdicao(serie, [], [reg("2026-12-03")], pedido, { data: "2026-12-08" }, "2026-12-06"));
    expect(e.message).toMatch(/Desfaça o registro/);
    expect(planejarEdicao(serie, [], [], pedido, { data: "2026-12-08" }, "2026-12-06").acao).toBe("gravarExcecao");
    // Para hoje ou para o passado, pode (os pontos mudam de dia; ver planejarRedataDePontos).
    expect(planejarEdicao(serie, [], [reg("2026-12-03")], pedido, { data: "2026-12-06" }, "2026-12-06").acao).toBe(
      "gravarExcecao",
    );
  });

  it("só o título: exceção sem mover; a série continua intacta", () => {
    const plano = so(
      planejarEdicao(serie, [], [], { escopo: "esta", dataOcorrencia: "2026-12-03" }, { titulo: "Prova" }, HOJE),
      "gravarExcecao",
    );
    expect(plano.excecao.movida).toBeNull();
    expect(plano.excecao.titulo).toBe("Prova");
    const os = expandirOcorrencias(serie, [plano.excecao], "2026-12-02", "2026-12-04", SP);
    expect(os.map((o) => o.titulo)).toEqual(["Aula", "Prova", "Aula"]);
  });

  it("soma à exceção que já existia (mover depois de renomear mantém o nome)", () => {
    const antes = excecao({ dataOriginal: "2026-12-03", titulo: "Prova" });
    const plano = so(
      planejarEdicao(serie, [antes], [], { escopo: "esta", dataOcorrencia: "2026-12-03" }, { horaInicio: 540 }, HOJE),
      "gravarExcecao",
    );
    expect(plano.excecao.titulo).toBe("Prova");
    expect(plano.excecao.movida).toEqual({ data: "2026-12-03", horaInicio: 540, duracaoMinutos: 60 });
  });

  it("voltar ao que a série diz apaga a exceção; sem exceção, não há o que fazer", () => {
    const antes = excecao({ dataOriginal: "2026-12-03", titulo: "Prova" });
    const pedido = { escopo: "esta" as const, dataOcorrencia: "2026-12-03" };
    expect(planejarEdicao(serie, [antes], [], pedido, { titulo: "Aula" }, HOJE)).toEqual({
      acao: "removerExcecao",
      dataOriginal: "2026-12-03",
      registros: [],
    });
    expect(planejarEdicao(serie, [], [], pedido, { horaInicio: 480 }, HOJE)).toEqual({ acao: "nada" });
  });

  it("recusa mudar a repetição, ocorrência inexistente ou cancelada", () => {
    const pedido = { escopo: "esta" as const, dataOcorrencia: "2026-12-03" };
    expect(erro(() => planejarEdicao(serie, [], [], pedido, { recorrencia: null }, HOJE)).statusCode).toBe(422);
    expect(
      erro(() => planejarEdicao(serie, [], [], { escopo: "esta", dataOcorrencia: "2026-11-30" }, {}, HOJE)).statusCode,
    ).toBe(404);
    const cancelada = excecao({ dataOriginal: "2026-12-03", cancelada: true });
    expect(erro(() => planejarEdicao(serie, [cancelada], [], pedido, {}, HOJE)).statusCode).toBe(404);
    expect(erro(() => planejarEdicao(serie, [], [], { escopo: "esta" }, {}, HOJE)).statusCode).toBe(422);
  });

  it("recusa evento de série com mais de 24 h numa ocorrência", () => {
    const pedido = { escopo: "esta" as const, dataOcorrencia: "2026-12-03" };
    expect(erro(() => planejarEdicao(serie, [], [], pedido, { duracaoMinutos: 1500 }, HOJE)).statusCode).toBe(422);
  });
});

describe("editar todas", () => {
  it("série que ainda não começou: mudar a hora move todas e mantém as exceções", () => {
    const excecoes = [excecao({ dataOriginal: "2026-12-03", titulo: "Prova" })];
    const plano = so(
      planejarEdicao(serie, excecoes, [], { escopo: "todas", dataOcorrencia: "2026-12-05" }, {
        horaInicio: 7 * 60,
      }, HOJE),
      "atualizarItem",
    );
    expect(plano.item).toMatchObject({ id: "item-1", data: "2026-12-01", horaInicio: 420 });
    expect(plano.excecoesRemovidas).toEqual([]);
    expect(plano.excecoesGravadas).toEqual([]);
    expect(plano.registros).toEqual([]);
  });

  it("série em andamento: a hora nova vale de hoje em diante; o passado e os registros ficam (regra B)", () => {
    const excecoes = [
      excecao({ dataOriginal: "2026-12-03", titulo: "Prova" }),
      excecao({ dataOriginal: "2026-12-07", titulo: "Revisão" }),
    ];
    const plano = so(
      planejarEdicao(serie, excecoes, [reg("2026-12-02")], { escopo: "todas", dataOcorrencia: "2026-12-07" }, {
        horaInicio: 7 * 60,
      }, "2026-12-05"),
      "dividirSerie",
    );
    expect(plano.original).toMatchObject({ id: "item-1", data: "2026-12-01", horaInicio: 480 });
    expect(plano.original.recorrencia?.fim).toEqual({ tipo: "ate", data: "2026-12-04" });
    expect(plano.intermediaria).toBeNull();
    expect(plano.nova).toMatchObject({ data: "2026-12-05", horaInicio: 420, recorrencia: { fim: { tipo: "nunca" } } });
    expect(plano.excecoesRemovidasDaOriginal).toEqual(["2026-12-07"]);
    expect(plano.excecoesDaNova.map((e) => e.dataOriginal)).toEqual(["2026-12-07"]);
    expect(plano.registros).toEqual([]);
  });

  it("ocorrência de hoje já registrada fica como está: a mudança vale de amanhã", () => {
    const plano = so(
      planejarEdicao(serie, [], [reg("2026-12-05")], { escopo: "todas", dataOcorrencia: "2026-12-05" }, {
        horaInicio: 7 * 60,
      }, "2026-12-05"),
      "dividirSerie",
    );
    expect(plano.original.recorrencia?.fim).toEqual({ tipo: "ate", data: "2026-12-05" });
    expect(plano.nova.data).toBe("2026-12-06");
    expect(plano.registros).toEqual([]);
  });

  it("título muda também no passado; horário, só de hoje em diante", () => {
    const plano = so(
      planejarEdicao(serie, [], [reg("2026-12-02")], { escopo: "todas", dataOcorrencia: "2026-12-07" }, {
        titulo: "Aula nova",
        horaInicio: 7 * 60,
      }, "2026-12-05"),
      "dividirSerie",
    );
    expect(plano.original).toMatchObject({ titulo: "Aula nova", horaInicio: 480 });
    expect(plano.nova).toMatchObject({ titulo: "Aula nova", horaInicio: 420, data: "2026-12-05" });
  });

  it("trocar a regra: de hoje em diante; exceções que a regra nova ainda gera seguem", () => {
    const segundas: RegraDeRecorrencia = {
      frequencia: "semanal",
      intervalo: 1,
      diasDaSemana: [1],
      fim: { tipo: "nunca" },
    };
    const excecoes = [
      excecao({ dataOriginal: "2026-12-07", titulo: "Segunda especial" }),
      excecao({ dataOriginal: "2026-12-08", cancelada: true }),
    ];
    const plano = so(
      planejarEdicao(
        serie,
        excecoes,
        [reg("2026-12-01")],
        { escopo: "todas", dataOcorrencia: "2026-12-07" },
        { recorrencia: segundas },
        "2026-12-05",
      ),
      "dividirSerie",
    );
    expect(plano.original.recorrencia?.fim).toEqual({ tipo: "ate", data: "2026-12-04" });
    // 05/12 é sábado: a regra nova começa na segunda 07/12.
    expect(plano.nova.data).toBe("2026-12-07");
    expect(plano.excecoesDaNova.map((e) => e.titulo)).toEqual(["Segunda especial"]);
    expect(plano.registros).toEqual([]);
  });

  it("recusa a regra nova que faria sumir uma ocorrência registrada (movida para o passado)", () => {
    const segundas: RegraDeRecorrencia = { frequencia: "semanal", intervalo: 1, diasDaSemana: [1], fim: { tipo: "nunca" } };
    // A de terça 08/12 foi adiantada para 04/12 e registrada; a regra nova não tem 08/12.
    const adiantada = excecao({ dataOriginal: "2026-12-08", movida: { data: "2026-12-04", horaInicio: 480, duracaoMinutos: 60 } });
    const e = erro(() =>
      planejarEdicao(serie, [adiantada], [reg("2026-12-08")], { escopo: "todas", dataOcorrencia: "2026-12-07" }, {
        recorrencia: segundas,
      }, "2026-12-05"),
    );
    expect(e.message).toMatch(/Desfaça o registro/);
  });

  it("deixar de repetir numa série que não começou vira item único no dia da ocorrência escolhida", () => {
    const plano = so(
      planejarEdicao(serie, [], [], { escopo: "todas", dataOcorrencia: "2026-12-04" }, {
        recorrencia: null,
      }, HOJE),
      "atualizarItem",
    );
    expect(plano.item).toMatchObject({ data: "2026-12-04", recorrencia: null });
    expect(plano.registros).toEqual([]);
  });

  it("deixar de repetir numa série em andamento encerra a série: o passado fica", () => {
    const plano = so(
      planejarEdicao(serie, [], [reg("2026-12-04")], { escopo: "todas", dataOcorrencia: "2026-12-04" }, {
        recorrencia: null,
      }, "2026-12-04"),
      "atualizarItem",
    );
    expect(plano.item.recorrencia?.fim).toEqual({ tipo: "ate", data: "2026-12-04" });
    expect(plano.registros).toEqual([]);
  });

  it("mover a data em 'todas' de série em andamento desloca a regra só de hoje em diante (regras B + C)", () => {
    const quartas = item({
      data: "2026-11-04",
      recorrencia: { frequencia: "semanal", intervalo: 1, diasDaSemana: [3], fim: { tipo: "nunca" } },
    });
    // Hoje é quarta 02/12; arrastar a quarta 25/11 (passado) para quinta 26/11.
    const plano = so(
      planejarEdicao(quartas, [], [reg("2026-11-25")], { escopo: "todas", dataOcorrencia: "2026-11-25" }, {
        data: "2026-11-26",
      }, "2026-12-02"),
      "dividirSerie",
    );
    expect(plano.original.recorrencia?.fim).toEqual({ tipo: "ate", data: "2026-12-01" });
    expect(plano.nova).toMatchObject({ data: "2026-12-03", recorrencia: { diasDaSemana: [4] } });
    expect(plano.registros).toEqual([]);
  });
});

describe("editar esta e as seguintes", () => {
  it("divide: a original termina na véspera e a nova começa na ocorrência", () => {
    const comFim = item({ recorrencia: { ...diaria, fim: { tipo: "vezes", vezes: 10 } } });
    const excecoes = [
      excecao({ dataOriginal: "2026-12-02", titulo: "Antes" }),
      excecao({ dataOriginal: "2026-12-04", titulo: "A própria" }),
      excecao({ dataOriginal: "2026-12-06", cancelada: true }),
    ];
    const plano = so(
      planejarEdicao(
        comFim,
        excecoes,
        [reg("2026-12-02")],
        { escopo: "seguintes", dataOcorrencia: "2026-12-04" },
        { horaInicio: 18 * 60 },
        "2026-12-03",
      ),
      "dividirSerie",
    );
    expect(plano.original.recorrencia?.fim).toEqual({ tipo: "ate", data: "2026-12-03" });
    expect(plano.originalFicouVazia).toBe(false);
    // 3 das 10 ficaram na original (01, 02, 03): sobram 7.
    expect(plano.nova).toMatchObject({
      data: "2026-12-04",
      horaInicio: 1080,
      recorrencia: { frequencia: "diaria", fim: { tipo: "vezes", vezes: 7 } },
    });
    expect(plano.excecoesRemovidasDaOriginal).toEqual(["2026-12-04", "2026-12-06"]);
    // A própria ocorrência guarda o título dela (só o horário foi editado).
    expect(plano.excecoesDaNova.map((e) => [e.dataOriginal, e.titulo])).toEqual([
      ["2026-12-04", "A própria"],
      ["2026-12-06", null],
    ]);
    expect(plano.registros).toEqual([]);
    // As duas séries juntas: nenhuma data repetida, nenhuma perdida.
    const datas = [
      ...expandirOcorrencias(plano.original, excecoes.slice(0, 1), "2026-12-01", "2026-12-31", SP),
      ...expandirOcorrencias({ ...plano.nova, id: "nova" }, plano.excecoesDaNova, "2026-12-01", "2026-12-31", SP),
    ].map((o) => o.data);
    expect(datas).toEqual([
      "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05",
      "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10",
    ]);
  });

  it("mover a ocorrência para trás desloca a regra: a original vai até a véspera do início da nova", () => {
    // Sem sobreposição: a nova começa em 03 (05 → 03); as antigas de 03 e 04 somem.
    const plano = so(
      planejarEdicao(serie, [], [], { escopo: "seguintes", dataOcorrencia: "2026-12-05" }, { data: "2026-12-03" }, HOJE),
      "dividirSerie",
    );
    expect(plano.original.recorrencia?.fim).toEqual({ tipo: "ate", data: "2026-12-02" });
    expect(plano.nova.data).toBe("2026-12-03");
    expect(plano.excecoesDescartadas).toEqual([]);
  });

  it("a partir de um dia passado com texto e horário: três pedaços (passado, passado com texto, futuro)", () => {
    const plano = so(
      planejarEdicao(serie, [], [reg("2026-12-03"), reg("2026-12-01")], { escopo: "seguintes", dataOcorrencia: "2026-12-03" }, {
        titulo: "Nova",
        horaInicio: 600,
      }, "2026-12-05"),
      "dividirSerie",
    );
    expect(plano.original).toMatchObject({ titulo: "Aula", horaInicio: 480, recorrencia: { fim: { tipo: "ate", data: "2026-12-02" } } });
    expect(plano.intermediaria?.item).toMatchObject({
      data: "2026-12-03",
      titulo: "Nova",
      horaInicio: 480,
      recorrencia: { fim: { tipo: "ate", data: "2026-12-04" } },
    });
    expect(plano.nova).toMatchObject({ data: "2026-12-05", titulo: "Nova", horaInicio: 600 });
    expect(plano.registros).toEqual([
      { acao: "mover", de: "2026-12-03", para: "2026-12-03", serie: "intermediaria", dataDosPontos: "2026-12-03" },
    ]);
  });
  it("a partir da primeira ocorrência é o mesmo que todas", () => {
    const plano = planejarEdicao(serie, [], [], { escopo: "seguintes", dataOcorrencia: "2026-12-01" }, {
      titulo: "Aula nova",
    }, HOJE);
    expect(so(plano, "atualizarItem").item).toMatchObject({ id: "item-1", titulo: "Aula nova", data: "2026-12-01" });
  });

  it("avisa quando a original fica sem ocorrência viva", () => {
    const excecoes = [
      excecao({ dataOriginal: "2026-12-01", cancelada: true }),
      excecao({ dataOriginal: "2026-12-02", cancelada: true }),
    ];
    const plano = so(
      planejarEdicao(serie, excecoes, [], { escopo: "seguintes", dataOcorrencia: "2026-12-03" }, { horaInicio: 600 }, HOJE),
      "dividirSerie",
    );
    expect(plano.originalFicouVazia).toBe(true);
  });

  it("o fim 'até' anda junto com a regra deslocada", () => {
    const ate = item({ recorrencia: { ...diaria, fim: { tipo: "ate", data: "2026-12-05" } } });
    const plano = so(
      planejarEdicao(ate, [], [], { escopo: "seguintes", dataOcorrencia: "2026-12-04" }, { data: "2026-12-09" }, HOJE),
      "dividirSerie",
    );
    expect(plano.original.recorrencia?.fim).toEqual({ tipo: "ate", data: "2026-12-03" });
    expect(plano.nova).toMatchObject({ data: "2026-12-09", recorrencia: { fim: { tipo: "ate", data: "2026-12-10" } } });
  });

  it("mensal: dia 31 arrastado para o dia 1 vira 'todo dia 1'; 2ª terça + 1 vira a quarta daquela semana", () => {
    const dia31 = item({ data: "2027-01-31", recorrencia: { frequencia: "mensalDia", intervalo: 1, diaDoMes: 31, fim: { tipo: "nunca" } } });
    const p1 = so(
      planejarEdicao(dia31, [], [], { escopo: "seguintes", dataOcorrencia: "2027-03-31" }, { data: "2027-04-01" }, HOJE),
      "dividirSerie",
    );
    expect(p1.nova).toMatchObject({ data: "2027-04-01", recorrencia: { frequencia: "mensalDia", diaDoMes: 1 } });

    // 2ª terça de dez/2026 = 08/12; +1 = quarta 09/12, a 2ª quarta.
    const tercas = item({
      data: "2026-12-08",
      recorrencia: { frequencia: "mensalSemana", intervalo: 1, semanaDoMes: 2, diaDaSemana: 2, fim: { tipo: "nunca" } },
    });
    const p2 = so(
      planejarEdicao(tercas, [], [], { escopo: "todas", dataOcorrencia: "2026-12-08" }, { data: "2026-12-09" }, HOJE),
      "atualizarItem",
    );
    expect(p2.item).toMatchObject({ data: "2026-12-09", recorrencia: { semanaDoMes: 2, diaDaSemana: 3 } });
  });

  it("a cada 2 semanas: recusa a data que espalharia os dias por duas semanas", () => {
    const quinzenal = item({
      data: "2026-12-05",
      recorrencia: { frequencia: "semanal", intervalo: 2, diasDaSemana: [6, 0], fim: { tipo: "nunca" } },
    });
    // sáb + dom → dom + seg: domingo é o fim de uma semana e segunda o começo da outra.
    const e = erro(() =>
      planejarEdicao(quinzenal, [], [], { escopo: "todas", dataOcorrencia: "2026-12-05" }, { data: "2026-12-06" }, HOJE),
    );
    expect(e.statusCode).toBe(422);
    // sáb + dom → sex + sáb: cabe na mesma semana.
    const ok = so(
      planejarEdicao(quinzenal, [], [], { escopo: "todas", dataOcorrencia: "2026-12-05" }, { data: "2026-12-04" }, HOJE),
      "atualizarItem",
    );
    expect(ok.item.recorrencia).toMatchObject({ diasDaSemana: [5, 6] });
  });
});

describe("editar item único", () => {
  it("ignora o escopo; mover leva o registro junto (nunca para o futuro)", () => {
    const unico = item({ tipo: "atividade", duracaoMinutos: null, data: "2026-12-01" });
    const concluida: RegistroDeOcorrencia[] = [{ dataOcorrencia: "2026-12-01", resultado: "concluida" }];
    const plano = so(planejarEdicao(unico, [], concluida, { escopo: "esta" }, { data: "2026-12-02" }, "2026-12-03"), "atualizarItem");
    expect(plano.item.data).toBe("2026-12-02");
    expect(plano.registros).toEqual([
      { acao: "mover", de: "2026-12-01", para: "2026-12-02", serie: "mesma", dataDosPontos: "2026-12-02" },
    ]);
    expect(erro(() => planejarEdicao(unico, [], concluida, { escopo: "esta" }, { data: "2026-12-04" }, "2026-12-03")).message).toMatch(
      /Desfaça o registro/,
    );
  });
});

describe("excluir", () => {
  const pedido = (escopo: "esta" | "seguintes" | "todas", dataOcorrencia?: string) => ({ escopo, dataOcorrencia });

  it("item único e 'todas' excluem o item", () => {
    expect(planejarExclusao(item(), [], [], pedido("esta"))).toEqual({ acao: "excluirItem" });
    expect(planejarExclusao(serie, [], [], pedido("todas", "2026-12-03"))).toEqual({ acao: "excluirItem" });
  });

  it("só esta: cancela a ocorrência e remove o registro dela", () => {
    expect(planejarExclusao(serie, [], [reg("2026-12-03"), reg("2026-12-02")], pedido("esta", "2026-12-03"))).toEqual({
      acao: "cancelarOcorrencia",
      excecao: { dataOriginal: "2026-12-03", cancelada: true, movida: null, titulo: null, descricao: null, lembrete: null },
      registros: [{ acao: "remover", dataOcorrencia: "2026-12-03" }],
    });
  });

  it("só esta na última ocorrência viva de série finita exclui o item", () => {
    const duas = item({ recorrencia: { ...diaria, fim: { tipo: "vezes", vezes: 2 } } });
    const canceladas: Excecao[] = [excecao({ dataOriginal: "2026-12-01", cancelada: true })];
    expect(planejarExclusao(duas, canceladas, [], pedido("esta", "2026-12-02"))).toEqual({ acao: "excluirItem" });
  });

  it("esta e as seguintes: encerra na véspera e limpa o que vinha depois", () => {
    const excecoes = [
      excecao({ dataOriginal: "2026-12-02", titulo: "Fica" }),
      excecao({ dataOriginal: "2026-12-09", titulo: "Sai" }),
    ];
    const plano = planejarExclusao(serie, excecoes, [reg("2026-12-02"), reg("2026-12-05")], pedido("seguintes", "2026-12-05"));
    expect(plano).toEqual({
      acao: "encerrarSerie",
      item: { ...serie, recorrencia: { ...diaria, fim: { tipo: "ate", data: "2026-12-04" } } },
      excecoesRemovidas: ["2026-12-09"],
      registros: [{ acao: "remover", dataOcorrencia: "2026-12-05" }],
    });
  });

  it("esta e as seguintes a partir da primeira exclui o item", () => {
    expect(planejarExclusao(serie, [], [], pedido("seguintes", "2026-12-01"))).toEqual({ acao: "excluirItem" });
  });
});
