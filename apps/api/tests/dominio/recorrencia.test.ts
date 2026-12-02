import { describe, expect, it } from "vitest";
import {
  colunasDaRegra,
  compararOcorrencias,
  contarDatasAntes,
  datasDaSerie,
  expandirOcorrencias,
  prepararItem,
  primeiraDataDaSerie,
  problemasDoItem,
  type RegraDeRecorrencia,
  regraDasColunas,
  temOcorrenciaViva,
  ultimaDataDaSerie,
} from "../../src/dominio/agenda/index.js";
import { ErroDeDominio } from "../../src/lib/erros.js";
import { excecao, item } from "./apoio.js";

const NY = "America/New_York";
const SP = "America/Sao_Paulo";
const nunca = { tipo: "nunca" } as const;

describe("datas da regra", () => {
  it("diária a cada 2 dias", () => {
    const r: RegraDeRecorrencia = { frequencia: "diaria", intervalo: 2, fim: nunca };
    expect(datasDaSerie("2026-12-01", r, { ate: "2026-12-08" })).toEqual([
      "2026-12-01",
      "2026-12-03",
      "2026-12-05",
      "2026-12-07",
    ]);
  });

  it("dias da semana (seg/qua/sex) começando numa quarta", () => {
    const r: RegraDeRecorrencia = {
      frequencia: "semanal",
      intervalo: 1,
      diasDaSemana: [5, 1, 3],
      fim: nunca,
    };
    expect(datasDaSerie("2026-12-02", r, { ate: "2026-12-09" })).toEqual([
      "2026-12-02",
      "2026-12-04",
      "2026-12-07",
      "2026-12-09",
    ]);
  });

  it("a cada 2 semanas, ter e qui, semanas de segunda a domingo", () => {
    const r: RegraDeRecorrencia = {
      frequencia: "semanal",
      intervalo: 2,
      diasDaSemana: [2, 4],
      fim: nunca,
    };
    expect(datasDaSerie("2026-12-01", r, { ate: "2026-12-31" })).toEqual([
      "2026-12-01",
      "2026-12-03",
      "2026-12-15",
      "2026-12-17",
      "2026-12-29",
      "2026-12-31",
    ]);
  });

  it("semanal no domingo: o domingo é o fim da semana, não o começo", () => {
    const r: RegraDeRecorrencia = {
      frequencia: "semanal",
      intervalo: 2,
      diasDaSemana: [0, 1],
      fim: nunca,
    };
    // Semana de 30/11: seg 30/11 e dom 06/12; pula a de 07/12; volta em 14/12.
    expect(datasDaSerie("2026-11-30", r, { ate: "2026-12-20" })).toEqual([
      "2026-11-30",
      "2026-12-06",
      "2026-12-14",
      "2026-12-20",
    ]);
  });

  it("mensal no dia 31 pula os meses sem 31", () => {
    const r: RegraDeRecorrencia = { frequencia: "mensalDia", intervalo: 1, diaDoMes: 31, fim: nunca };
    expect(datasDaSerie("2027-01-31", r, { ate: "2027-12-31" })).toEqual([
      "2027-01-31",
      "2027-03-31",
      "2027-05-31",
      "2027-07-31",
      "2027-08-31",
      "2027-10-31",
      "2027-12-31",
    ]);
  });

  it("dia 29 de fevereiro só nos bissextos (anual = a cada 12 meses)", () => {
    const r: RegraDeRecorrencia = { frequencia: "mensalDia", intervalo: 12, diaDoMes: 29, fim: nunca };
    expect(datasDaSerie("2028-02-29", r, { ate: "2036-12-31" })).toEqual([
      "2028-02-29",
      "2032-02-29",
      "2036-02-29",
    ]);
  });

  it("5ª terça só nos meses que têm cinco terças", () => {
    const r: RegraDeRecorrencia = {
      frequencia: "mensalSemana",
      intervalo: 1,
      semanaDoMes: 5,
      diaDaSemana: 2,
      fim: nunca,
    };
    expect(datasDaSerie("2026-12-29", r, { ate: "2027-12-31" })).toEqual([
      "2026-12-29",
      "2027-03-30",
      "2027-06-29",
      "2027-08-31",
      "2027-11-30",
    ]);
  });

  it("2ª terça e última sexta de cada mês", () => {
    const segundaTerca: RegraDeRecorrencia = {
      frequencia: "mensalSemana",
      intervalo: 1,
      semanaDoMes: 2,
      diaDaSemana: 2,
      fim: nunca,
    };
    expect(datasDaSerie("2026-12-01", segundaTerca, { ate: "2027-02-28" })).toEqual([
      "2026-12-08",
      "2027-01-12",
      "2027-02-09",
    ]);
    const ultimaSexta: RegraDeRecorrencia = {
      frequencia: "mensalSemana",
      intervalo: 1,
      semanaDoMes: -1,
      diaDaSemana: 5,
      fim: nunca,
    };
    expect(datasDaSerie("2026-12-01", ultimaSexta, { ate: "2027-02-28" })).toEqual([
      "2026-12-25",
      "2027-01-29",
      "2027-02-26",
    ]);
  });

  it("fim em data é inclusivo", () => {
    const r: RegraDeRecorrencia = {
      frequencia: "diaria",
      intervalo: 1,
      fim: { tipo: "ate", data: "2026-12-03" },
    };
    expect(datasDaSerie("2026-12-01", r, { ate: "2027-01-01" })).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
    expect(ultimaDataDaSerie("2026-12-01", r)).toBe("2026-12-03");
  });

  it("fim após N vezes: mês pulado não conta", () => {
    const r: RegraDeRecorrencia = {
      frequencia: "mensalDia",
      intervalo: 1,
      diaDoMes: 31,
      fim: { tipo: "vezes", vezes: 3 },
    };
    expect(datasDaSerie("2027-01-31", r, { ate: "2030-01-01" })).toEqual([
      "2027-01-31",
      "2027-03-31",
      "2027-05-31",
    ]);
    expect(ultimaDataDaSerie("2027-01-31", r)).toBe("2027-05-31");
  });

  it("com N vezes, a janela no meio ainda conta desde o início", () => {
    const r: RegraDeRecorrencia = {
      frequencia: "diaria",
      intervalo: 1,
      fim: { tipo: "vezes", vezes: 5 },
    };
    expect(datasDaSerie("2026-12-01", r, { desde: "2026-12-04", ate: "2026-12-10" })).toEqual([
      "2026-12-04",
      "2026-12-05",
    ]);
    expect(contarDatasAntes("2026-12-01", r, "2026-12-04")).toBe(3);
  });

  it("janela anos à frente sem gerar tudo desde o início", () => {
    const r: RegraDeRecorrencia = { frequencia: "diaria", intervalo: 3, fim: nunca };
    // 2026-12-01 + 3k: 2036-12-01 está a 3653 dias (não múltiplo de 3); 3654 é.
    expect(datasDaSerie("2026-12-01", r, { desde: "2036-12-01", ate: "2036-12-06" })).toEqual([
      "2036-12-02",
      "2036-12-05",
    ]);
  });

  it("primeira data: a série começa no primeiro dia da regra ≥ início", () => {
    const tercas: RegraDeRecorrencia = {
      frequencia: "semanal",
      intervalo: 1,
      diasDaSemana: [2],
      fim: nunca,
    };
    expect(primeiraDataDaSerie("2026-12-02", tercas)).toBe("2026-12-08");
    const nuncaCasa: RegraDeRecorrencia = {
      frequencia: "mensalDia",
      intervalo: 12,
      diaDoMes: 30,
      fim: nunca,
    };
    expect(primeiraDataDaSerie("2027-02-01", nuncaCasa)).toBeNull();
  });

  it("colunas ⇄ regra, ida e volta", () => {
    const regras: (RegraDeRecorrencia | null)[] = [
      null,
      { frequencia: "diaria", intervalo: 3, fim: { tipo: "vezes", vezes: 10 } },
      { frequencia: "semanal", intervalo: 2, diasDaSemana: [1, 3, 5], fim: nunca },
      { frequencia: "mensalDia", intervalo: 1, diaDoMes: 31, fim: { tipo: "ate", data: "2027-12-31" } },
      { frequencia: "mensalSemana", intervalo: 1, semanaDoMes: -1, diaDaSemana: 5, fim: nunca },
    ];
    for (const r of regras) expect(regraDasColunas(colunasDaRegra(r))).toEqual(r);
    expect(colunasDaRegra(null).frequencia).toBe("unica");
  });
});

describe("validação e preparo do item", () => {
  it("move o início de uma série para a primeira data da regra", () => {
    const pronto = prepararItem(
      item({
        data: "2026-12-02",
        recorrencia: { frequencia: "semanal", intervalo: 1, diasDaSemana: [2], fim: nunca },
      }),
    );
    expect(pronto.data).toBe("2026-12-08");
  });

  it("normaliza o horário ao tipo", () => {
    const atividade = prepararItem(item({ tipo: "atividade", duracaoMinutos: 90 }));
    expect(atividade.duracaoMinutos).toBeNull();
    const diaInteiro = prepararItem(item({ horaInicio: null, duracaoMinutos: 30 }));
    expect(diaInteiro.duracaoMinutos).toBeNull();
    const semDuracao = prepararItem(item({ duracaoMinutos: null }));
    expect(semDuracao.duracaoMinutos).toBe(60);
  });

  it("acusa os casos proibidos", () => {
    const diaria: RegraDeRecorrencia = { frequencia: "diaria", intervalo: 1, fim: nunca };
    expect(problemasDoItem(item({ recorrencia: diaria, duracaoMinutos: 1441 }))).toContain(
      "Evento que se repete dura de 1 minuto a 24 horas.",
    );
    expect(
      problemasDoItem(item({ recorrencia: diaria, horaInicio: null, duracaoMinutos: null, duracaoDias: 2 })),
    ).toContain("Evento de dia inteiro que se repete ocupa um dia só.");
    expect(problemasDoItem(item({ titulo: "  " }))).toContain("O título é obrigatório.");
    expect(
      problemasDoItem(
        item({ recorrencia: { ...diaria, fim: { tipo: "ate", data: "2026-11-30" } } }),
      ),
    ).toContain("A repetição termina antes de começar.");
    expect(
      problemasDoItem(
        item({
          data: "2027-02-01",
          recorrencia: { frequencia: "mensalDia", intervalo: 12, diaDoMes: 30, fim: nunca },
        }),
      ),
    ).toContain("A repetição não gera nenhuma data.");
    expect(
      problemasDoItem(
        item({ recorrencia: { frequencia: "semanal", intervalo: 0, diasDaSemana: [], fim: nunca } }),
      ),
    ).toEqual(["O intervalo da repetição vai de 1 a 999.", "Escolha ao menos um dia da semana."]);
    expect(() => prepararItem(item({ horaInicio: 1440 }))).toThrow(ErroDeDominio);
  });
});

describe("expandir ocorrências", () => {
  const diaria: RegraDeRecorrencia = { frequencia: "diaria", intervalo: 1, fim: nunca };

  it("08:00–09:00 continua 08:00–09:00 através do horário de verão (Nova York)", () => {
    const serie = item({ data: "2026-03-06", recorrencia: diaria });
    const os = expandirOcorrencias(serie, [], "2026-03-07", "2026-03-09", NY);
    expect(os.map((o) => [o.inicio.toISOString(), o.fim.toISOString()])).toEqual([
      ["2026-03-07T13:00:00.000Z", "2026-03-07T14:00:00.000Z"],
      ["2026-03-08T12:00:00.000Z", "2026-03-08T13:00:00.000Z"],
      ["2026-03-09T12:00:00.000Z", "2026-03-09T13:00:00.000Z"],
    ]);
  });

  it("na volta do horário (1º/11), 08:00 passa a ser 13:00Z", () => {
    const serie = item({ data: "2026-10-30", recorrencia: diaria });
    const os = expandirOcorrencias(serie, [], "2026-10-31", "2026-11-01", NY);
    expect(os.map((o) => o.inicio.toISOString())).toEqual([
      "2026-10-31T12:00:00.000Z",
      "2026-11-01T13:00:00.000Z",
    ]);
  });

  it("ocorrência às 02:30 no dia do pulo cai às 03:30", () => {
    const serie = item({ data: "2026-03-07", horaInicio: 150, recorrencia: diaria });
    const [o] = expandirOcorrencias(serie, [], "2026-03-08", "2026-03-08", NY);
    expect(o?.inicio.toISOString()).toBe("2026-03-08T07:30:00.000Z");
    expect(o?.fim.toISOString()).toBe("2026-03-08T08:30:00.000Z");
  });

  it("evento das 23:00 às 01:00 aparece também na janela do dia seguinte", () => {
    const serie = item({ data: "2026-12-01", horaInicio: 23 * 60, duracaoMinutos: 120, recorrencia: diaria });
    const os = expandirOcorrencias(serie, [], "2026-12-03", "2026-12-03", SP);
    expect(os.map((o) => o.dataOriginal)).toEqual(["2026-12-02", "2026-12-03"]);
    expect(os[0]?.ultimoDia).toBe("2026-12-03");
  });

  it("evento das 23:00 às 24:00 não toca o dia seguinte", () => {
    const serie = item({ horaInicio: 23 * 60, duracaoMinutos: 60, recorrencia: diaria });
    const os = expandirOcorrencias(serie, [], "2026-12-03", "2026-12-03", SP);
    expect(os.map((o) => o.dataOriginal)).toEqual(["2026-12-03"]);
  });

  it("exceções: cancela, move (para dentro e para fora da janela) e muda o texto", () => {
    const serie = item({ recorrencia: diaria });
    const excecoes = [
      excecao({ dataOriginal: "2026-12-02", cancelada: true }),
      excecao({ dataOriginal: "2026-12-03", movida: { data: "2026-12-20", horaInicio: 600, duracaoMinutos: 30 } }),
      excecao({ dataOriginal: "2026-11-20", movida: { data: "2026-12-04", horaInicio: 600, duracaoMinutos: 30 } }),
      excecao({ dataOriginal: "2026-12-30", movida: { data: "2026-12-04", horaInicio: 420, duracaoMinutos: 30 } }),
      excecao({ dataOriginal: "2026-12-04", titulo: "Aula extra" }),
    ];
    const os = expandirOcorrencias(serie, excecoes, "2026-12-01", "2026-12-04", SP);
    expect(os.map((o) => [o.dataOriginal, o.data, o.titulo, o.movida])).toEqual([
      ["2026-12-01", "2026-12-01", "Aula", false],
      // 30/12 movida para 04/12 às 07:00 aparece antes das 08:00 do dia; 20/11 é antes do início.
      ["2026-12-30", "2026-12-04", "Aula", true],
      ["2026-12-04", "2026-12-04", "Aula extra", false],
    ]);
  });

  it("evento de dia inteiro de vários dias aparece em toda a janela que toca", () => {
    const viagem = item({ data: "2026-12-10", horaInicio: null, duracaoMinutos: null, duracaoDias: 3 });
    const [o] = expandirOcorrencias(viagem, [], "2026-12-12", "2026-12-20", SP);
    expect(o?.diaInteiro).toBe(true);
    expect(o?.ultimoDia).toBe("2026-12-12");
    expect(o?.fim.toISOString()).toBe("2026-12-13T03:00:00.000Z");
    expect(expandirOcorrencias(viagem, [], "2026-12-13", "2026-12-20", SP)).toEqual([]);
  });

  it("atividade: sem hora ocupa o dia; com hora é pontual", () => {
    const semHora = item({ tipo: "atividade", horaInicio: null, duracaoMinutos: null });
    const [a] = expandirOcorrencias(semHora, [], "2026-12-01", "2026-12-01", SP);
    expect(a?.diaInteiro).toBe(false);
    expect(a?.fim.toISOString()).toBe("2026-12-02T03:00:00.000Z");
    const comHora = item({ tipo: "atividade", duracaoMinutos: null });
    const [b] = expandirOcorrencias(comHora, [], "2026-12-01", "2026-12-01", SP);
    expect(b?.fim).toEqual(b?.inicio);
  });

  it("ordena por início, com o dia inteiro antes no mesmo instante", () => {
    const os = [
      ...expandirOcorrencias(item({ id: "b", titulo: "B" }), [], "2026-12-01", "2026-12-01", SP),
      ...expandirOcorrencias(
        item({ id: "c", titulo: "C", horaInicio: null, duracaoMinutos: null }),
        [],
        "2026-12-01",
        "2026-12-01",
        SP,
      ),
      ...expandirOcorrencias(item({ id: "a", titulo: "A", horaInicio: 7 * 60 }), [], "2026-12-01", "2026-12-01", SP),
    ].sort(compararOcorrencias);
    expect(os.map((o) => o.titulo)).toEqual(["C", "A", "B"]);
  });

  it("janela invertida devolve vazio", () => {
    expect(expandirOcorrencias(item(), [], "2026-12-02", "2026-12-01", SP)).toEqual([]);
  });
});

describe("série vazia", () => {
  it("série finita com todas as datas canceladas não tem ocorrência viva", () => {
    const serie = item({
      recorrencia: { frequencia: "diaria", intervalo: 1, fim: { tipo: "vezes", vezes: 2 } },
    });
    const canceladas = [
      excecao({ dataOriginal: "2026-12-01", cancelada: true }),
      excecao({ dataOriginal: "2026-12-02", cancelada: true }),
    ];
    expect(temOcorrenciaViva(serie, canceladas.slice(0, 1))).toBe(true);
    expect(temOcorrenciaViva(serie, canceladas)).toBe(false);
    expect(temOcorrenciaViva(item({ recorrencia: { frequencia: "diaria", intervalo: 1, fim: nunca } }), canceladas)).toBe(true);
  });
});
