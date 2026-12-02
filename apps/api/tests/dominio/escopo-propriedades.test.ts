import { describe, expect, it } from "vitest";
import {
  datasDaSerie,
  type Excecao,
  expandirOcorrencias,
  type ItemDeAgenda,
  type PlanoDeEdicao,
  planejarEdicao,
  planejarExclusao,
  type RegistroDeOcorrencia,
  type RegraDeRecorrencia,
} from "../../src/dominio/agenda/index.js";
import { type DataCivil, somarDias } from "../../src/dominio/datas/index.js";
import { excecao, item } from "./apoio.js";
import { type Aleatorio, aleatorio, regraAleatoria } from "./gerador.js";

/**
 * Escopo "esta e as seguintes" / "todas" / "só esta" sobre séries sorteadas:
 * dividir não pode duplicar nem perder ocorrência, nem largar exceção ou registro.
 */

const SP = "America/Sao_Paulo";
const NY = "America/New_York";
/** Hoje (quarta) para as edições: as séries sorteadas cobrem passado e futuro. */
const HOJE = "2026-12-02";

/** Uma ocorrência viva vista de fora: identidade e onde/como cai. */
const chaveDe = (o: { dataOriginal: DataCivil; data: DataCivil; horaInicio: number | null; titulo: string }) =>
  `${o.dataOriginal}>${o.data}@${o.horaInicio}:${o.titulo}`;

function serieSorteada(r: Aleatorio) {
  for (;;) {
    const { inicio, regra } = regraAleatoria(r);
    const serie = item({ data: inicio, recorrencia: regra });
    const ate = somarDias(inicio, 500);
    const datas = datasDaSerie(inicio, regra, { ate });
    // Precisa de ao menos 3 datas e de a primeira ser o próprio início (item já preparado).
    if (datas.length >= 3 && datas[0] === inicio) return { serie, datas, ate };
  }
}

function excecoesSorteadas(r: Aleatorio, datas: DataCivil[], poupar: DataCivil): Excecao[] {
  const excecoes: Excecao[] = [];
  for (const d of datas) {
    if (d === poupar || r.proximo() > 0.25) continue;
    const tipo = r.int(0, 2);
    if (tipo === 0) excecoes.push(excecao({ dataOriginal: d, cancelada: true }));
    else if (tipo === 1) excecoes.push(excecao({ dataOriginal: d, titulo: `Renomeada ${d}` }));
    else
      excecoes.push(
        excecao({ dataOriginal: d, movida: { data: somarDias(d, r.int(-3, 3)), horaInicio: 600, duracaoMinutos: 30 } }),
      );
  }
  return excecoes;
}

function so<A extends PlanoDeEdicao["acao"]>(plano: PlanoDeEdicao, acao: A) {
  expect(plano.acao).toBe(acao);
  return plano as Extract<PlanoDeEdicao, { acao: A }>;
}

const expandir = (i: ItemDeAgenda, ex: readonly Excecao[], de: DataCivil, ate: DataCivil, fuso = SP) =>
  expandirOcorrencias(i, ex, de, ate, fuso);

describe("dividir a série ('esta e as seguintes') sem duplicar nem perder", () => {
  it("só texto: original + nova = a série de antes (exceções e registros incluídos), 250 sorteios", () => {
    const r = aleatorio(2026);
    for (let n = 0; n < 250; n++) {
      const { serie, datas, ate } = serieSorteada(r);
      const chave = datas[r.int(1, datas.length - 1)]!;
      const excecoes = excecoesSorteadas(r, datas, chave);
      const vivas = datas.filter((d) => !excecoes.some((e) => e.dataOriginal === d && e.cancelada));
      const registros: RegistroDeOcorrencia[] = vivas
        .filter(() => r.proximo() < 0.3)
        .map((d) => ({ dataOcorrencia: d, resultado: "fui" }));
      const ctx = JSON.stringify({ serie: serie.recorrencia, data: serie.data, chave, excecoes });

      const plano = so(
        planejarEdicao(serie, excecoes, registros, { escopo: "seguintes", dataOcorrencia: chave }, { titulo: "Nova" }, HOJE),
        "dividirSerie",
      );
      const ficam = excecoes.filter((e) => !plano.excecoesRemovidasDaOriginal.includes(e.dataOriginal));
      const de = somarDias(serie.data, -5);
      const fim = somarDias(ate, 5);
      const antes = expandir(serie, excecoes, de, fim).map((o) =>
        chaveDe({ ...o, titulo: o.dataOriginal >= chave && o.titulo === "Aula" ? "Nova" : o.titulo }),
      );
      const depois = [
        ...(plano.originalFicouVazia ? [] : expandir(plano.original, ficam, de, fim)),
        ...expandir({ ...plano.nova, id: "nova" }, plano.excecoesDaNova, de, fim),
      ].map(chaveDe);
      // Com "vezes", a série de antes pode ter datas depois de `ate`; a comparação é na janela.
      expect(depois.sort(), ctx).toEqual(antes.sort());

      // "vezes": a soma das duas é o total de antes.
      if (serie.recorrencia!.fim.tipo === "vezes" && plano.nova.recorrencia?.fim.tipo === "vezes") {
        const daOriginal = datasDaSerie(plano.original.data, plano.original.recorrencia!, { ate: fim }).length;
        expect(daOriginal + plano.nova.recorrencia.fim.vezes, ctx).toBe(serie.recorrencia!.fim.vezes);
      }

      // Registros: os de antes do corte ficam; os seguintes vão para a nova com a mesma chave.
      for (const reg of registros) {
        const ajuste = plano.registros.find((a) => ("de" in a ? a.de : a.dataOcorrencia) === reg.dataOcorrencia);
        if (reg.dataOcorrencia < chave) expect(ajuste, ctx).toBeUndefined();
        else expect(ajuste, ctx).toMatchObject({ acao: "mover", para: reg.dataOcorrencia, serie: "nova" });
      }
    }
  });

  it("excluir 'esta e as seguintes': sobra exatamente o que vinha antes, 200 sorteios", () => {
    const r = aleatorio(11);
    for (let n = 0; n < 200; n++) {
      const { serie, datas, ate } = serieSorteada(r);
      const chave = datas[r.int(1, datas.length - 1)]!;
      const excecoes = excecoesSorteadas(r, datas, chave);
      const plano = planejarExclusao(serie, excecoes, [], { escopo: "seguintes", dataOcorrencia: chave });
      const esperado = expandir(serie, excecoes, somarDias(serie.data, -5), somarDias(ate, 5))
        .filter((o) => o.dataOriginal < chave)
        .map(chaveDe);
      if (plano.acao === "excluirItem") {
        expect(esperado).toEqual([]);
        continue;
      }
      expect(plano.acao).toBe("encerrarSerie");
      if (plano.acao !== "encerrarSerie") continue;
      const ficam = excecoes.filter((e) => !plano.excecoesRemovidas.includes(e.dataOriginal));
      const sobra = expandir(plano.item, ficam, somarDias(serie.data, -5), somarDias(ate, 5)).map(chaveDe);
      expect(sobra.sort()).toEqual(esperado.sort());
    }
  });

  it("'todas' só com texto não perde ocorrência, exceção nem registro", () => {
    const r = aleatorio(77);
    for (let n = 0; n < 100; n++) {
      const { serie, datas } = serieSorteada(r);
      const chave = r.escolher(datas);
      const excecoes = excecoesSorteadas(r, datas, chave);
      const registros = datas.slice(0, 3).map((d): RegistroDeOcorrencia => ({ dataOcorrencia: d, resultado: "fui" }));
      const vivos = registros.filter((x) => !excecoes.some((e) => e.dataOriginal === x.dataOcorrencia && e.cancelada));
      const plano = so(
        planejarEdicao(serie, excecoes, vivos, { escopo: "todas", dataOcorrencia: chave }, { titulo: "Nova" }, HOJE),
        "atualizarItem",
      );
      expect(plano.item.data).toBe(serie.data);
      expect(plano.excecoesRemovidas).toEqual([]);
      expect(plano.registros).toEqual([]);
    }
  });

  it("dividir uma série das 01:30 em Nova York na semana da volta do horário", () => {
    const serie = item({
      data: "2026-10-26",
      horaInicio: 90,
      duracaoMinutos: 60,
      recorrencia: { frequencia: "diaria", intervalo: 1, fim: { tipo: "nunca" } },
    });
    const plano = so(
      planejarEdicao(serie, [], [], { escopo: "seguintes", dataOcorrencia: "2026-11-01" }, { titulo: "Nova" }, HOJE),
      "dividirSerie",
    );
    const os = [
      ...expandir(plano.original, [], "2026-10-30", "2026-11-02", NY),
      ...expandir({ ...plano.nova, id: "nova" }, [], "2026-10-30", "2026-11-02", NY),
    ];
    expect(os.map((o) => [o.data, o.titulo, o.inicio.toISOString()])).toEqual([
      ["2026-10-30", "Aula", "2026-10-30T05:30:00.000Z"],
      ["2026-10-31", "Aula", "2026-10-31T05:30:00.000Z"],
      // 01:30 repetida: fica a primeira (EDT).
      ["2026-11-01", "Nova", "2026-11-01T05:30:00.000Z"],
      ["2026-11-02", "Nova", "2026-11-02T06:30:00.000Z"],
    ]);
  });
});

/**
 * Achados da revisão de QA de 2026-12-02, corrigidos pelo back com as decisões do tech
 * lead (decisoes/2026-12-02-modelo-v1.md): mudar a data desloca a regra; a agenda nova
 * vale de hoje em diante; ocorrência registrada não vai para o futuro nem some.
 */
describe("'esta e as seguintes' mudando a data (achado 1 do qa)", () => {
  const diaria: RegraDeRecorrencia = { frequencia: "diaria", intervalo: 1, fim: { tipo: "nunca" } };
  const serie = item({ recorrencia: diaria });
  const fui = (d: DataCivil): RegistroDeOcorrencia => ({ dataOcorrencia: d, resultado: "fui" });

  it("para a frente sobre ocorrência com registro: nenhum registro cai na mesma chave", () => {
    // Registros em 10 e 12 só existem se hoje for 12 ou depois.
    const plano = so(
      planejarEdicao(serie, [], [fui("2026-12-10"), fui("2026-12-12")], { escopo: "seguintes", dataOcorrencia: "2026-12-10" }, {
        data: "2026-12-12",
      }, "2026-12-12"),
      "dividirSerie",
    );
    const destinos = plano.registros.flatMap((a) => (a.acao === "mover" ? [a.para] : []));
    // Unique (item_id, data_ocorrencia) quebraria na transação.
    expect(new Set(destinos).size).toBe(destinos.length);
    // Registrada é passado: as duas ficam; a regra desloca a partir de amanhã (13 → 15).
    expect(plano.registros).toEqual([]);
    expect(plano.original.recorrencia?.fim).toEqual({ tipo: "ate", data: "2026-12-12" });
    expect(plano.nova.data).toBe("2026-12-15");
  });

  it("para a frente sobre dia cancelado: a ocorrência editada aparece no dia novo", () => {
    const cancelada = excecao({ dataOriginal: "2026-12-12", cancelada: true });
    const plano = so(
      planejarEdicao(serie, [cancelada], [], { escopo: "seguintes", dataOcorrencia: "2026-12-10" }, {
        data: "2026-12-12",
        horaInicio: 600,
      }, HOJE),
      "dividirSerie",
    );
    const os = expandir({ ...plano.nova, id: "nova" }, plano.excecoesDaNova, "2026-12-12", "2026-12-12");
    expect(os.map((o) => o.data)).toEqual(["2026-12-12"]);
    // O cancelamento segue a ocorrência dele (a de 12), que agora cai em 14.
    expect(plano.excecoesDaNova).toEqual([excecao({ dataOriginal: "2026-12-14", cancelada: true })]);
  });

  it("para trás: a original termina na véspera do início da nova; o que caía na janela some, sem dia duplicado", () => {
    // Arrastar 10 → 08 desloca a regra em -2 a partir da 10 (10→08, 11→09, …). Sem
    // sobreposição (2ª revisão do qa): a original vai até 07; as dela em 08 e 09 somem,
    // e o cancelamento da 09 (que ficou sem ocorrência) volta em `excecoesDescartadas`.
    const cancelada = excecao({ dataOriginal: "2026-12-09", cancelada: true });
    const plano = so(
      planejarEdicao(serie, [cancelada], [], { escopo: "seguintes", dataOcorrencia: "2026-12-10" }, { data: "2026-12-08" }, HOJE),
      "dividirSerie",
    );
    expect(plano.original.recorrencia?.fim).toEqual({ tipo: "ate", data: "2026-12-07" });
    expect(plano.excecoesRemovidasDaOriginal).toEqual(["2026-12-09"]);
    expect(plano.excecoesDescartadas).toEqual([cancelada]);
    const daOriginal = expandir(plano.original, [], "2026-12-07", "2026-12-11");
    const daNova = expandir({ ...plano.nova, id: "nova" }, plano.excecoesDaNova, "2026-12-07", "2026-12-11");
    expect(daOriginal.map((o) => o.data)).toEqual(["2026-12-07"]);
    expect(daNova.map((o) => o.data)).toEqual(["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
  });

  it("para trás sobre ocorrência registrada na janela: recusa", () => {
    // Hoje é 08 e a de hoje foi registrada. Arrastar 10 → 07: a 10 (→ 07) é descartada,
    // a 11 (→ 08) abre a nova hoje, e a 08 registrada da original cairia na janela.
    const e = (() => {
      try {
        planejarEdicao(serie, [], [fui("2026-12-08")], { escopo: "seguintes", dataOcorrencia: "2026-12-10" }, { data: "2026-12-07" }, "2026-12-08");
      } catch (erro) {
        return erro as { statusCode: number; message: string };
      }
      throw new Error("não recusou");
    })();
    expect(e.statusCode).toBe(422);
    expect(e.message).toMatch(/Desfaça o registro/);
  });

  it("semanal (quartas) arrastada para quinta: a editada cai na quinta e mais nada na semana", () => {
    const quartas = item({
      data: "2026-12-02",
      recorrencia: { frequencia: "semanal", intervalo: 1, diasDaSemana: [3], fim: { tipo: "nunca" } },
    });
    const plano = so(
      planejarEdicao(quartas, [], [], { escopo: "seguintes", dataOcorrencia: "2026-12-16" }, { data: "2026-12-17" }, HOJE),
      "dividirSerie",
    );
    const os = [
      ...expandir(plano.original, [], "2026-12-14", "2026-12-20"),
      ...expandir({ ...plano.nova, id: "nova" }, plano.excecoesDaNova, "2026-12-14", "2026-12-20"),
    ];
    expect(os.map((o) => o.data)).toEqual(["2026-12-17"]);
  });
});

describe("'todas' com data (achado 2 do qa)", () => {
  const quartas = item({
    data: "2026-12-02",
    recorrencia: { frequencia: "semanal", intervalo: 1, diasDaSemana: [3], fim: { tipo: "nunca" } },
  });

  it("mandar a data da própria ocorrência (form completo) não mexe no início nem nos registros", () => {
    const plano = so(
      planejarEdicao(quartas, [], [{ dataOcorrencia: "2026-12-02", resultado: "fui" }], { escopo: "todas", dataOcorrencia: "2026-12-16" }, {
        data: "2026-12-16",
        titulo: "Aula nova",
      }, HOJE),
      "atualizarItem",
    );
    expect(plano.item.data).toBe("2026-12-02");
    expect(plano.registros).toEqual([]);
  });

  it("arrastar quarta → quinta em 'todas' (série que começa hoje) muda a série inteira", () => {
    const plano = so(
      planejarEdicao(quartas, [], [], { escopo: "todas", dataOcorrencia: "2026-12-02" }, { data: "2026-12-03" }, HOJE),
      "atualizarItem",
    );
    expect(plano.item.data).toBe("2026-12-03");
    expect(plano.item.recorrencia).toMatchObject({ frequencia: "semanal", diasDaSemana: [4] });
  });
});

describe("regras novas sobre séries sorteadas (B e C)", () => {
  type Plano = ReturnType<typeof planejarEdicao>;
  /** Todas as ocorrências depois do plano, com as exceções de cada série. */
  function depoisDo(plano: Plano, serie: ItemDeAgenda, excecoes: readonly Excecao[], de: DataCivil, ate: DataCivil) {
    if (plano.acao === "atualizarItem") {
      const ficam = excecoes.filter((e) => !plano.excecoesRemovidas.includes(e.dataOriginal));
      return expandir(plano.item, [...ficam, ...plano.excecoesGravadas], de, ate);
    }
    if (plano.acao !== "dividirSerie") return expandir(serie, excecoes, de, ate);
    const ficam = excecoes.filter((e) => !plano.excecoesRemovidasDaOriginal.includes(e.dataOriginal));
    return [
      ...(plano.originalFicouVazia ? [] : expandir(plano.original, [...ficam, ...plano.excecoesGravadasNaOriginal], de, ate)),
      ...(plano.intermediaria ? expandir({ ...plano.intermediaria.item, id: "meio" }, plano.intermediaria.excecoes, de, ate) : []),
      ...expandir({ ...plano.nova, id: "nova" }, plano.excecoesDaNova, de, ate),
    ];
  }

  it("mudar horário, data ou regra em 'todas'/'seguintes' não mexe no passado nem nos registros dele, 300 sorteios", () => {
    const r = aleatorio(2027);
    let divisoes = 0;
    for (let n = 0; n < 300; n++) {
      const { serie, datas, ate } = serieSorteada(r);
      const hoje = datas[r.int(1, datas.length - 1)]!;
      const chave = r.escolher(datas);
      const excecoes = excecoesSorteadas(r, datas, chave);
      const vivas = datas.filter((d) => !excecoes.some((e) => e.dataOriginal === d && e.cancelada));
      // Registros só no passado (ou hoje), nunca em ocorrência movida para o futuro.
      const registros: RegistroDeOcorrencia[] = vivas
        .filter((d) => d <= hoje && r.proximo() < 0.3)
        .filter((d) => (excecoes.find((e) => e.dataOriginal === d)?.movida?.data ?? d) <= hoje)
        .map((d) => ({ dataOcorrencia: d, resultado: "fui" }));
      const sorteio = r.int(0, 2);
      const mudancas =
        sorteio === 0
          ? { horaInicio: r.int(0, 1439) }
          : sorteio === 1
            ? { data: somarDias(chave, r.int(-3, 3)) }
            : { recorrencia: regraAleatoria(r).regra };
      const escopo = r.proximo() < 0.5 ? ("todas" as const) : ("seguintes" as const);
      const ctx = JSON.stringify({ serie: serie.recorrencia, data: serie.data, hoje, chave, escopo, mudancas, excecoes, registros });

      let plano: Plano;
      try {
        plano = planejarEdicao(serie, excecoes, registros, { escopo, dataOcorrencia: chave }, mudancas, hoje);
      } catch (e) {
        // Recusas previstas: regra inválida / a cada N semanas espalhada / sem datas.
        expect((e as { statusCode?: number }).statusCode, ctx).toBe(422);
        continue;
      }
      if (plano.acao === "dividirSerie") divisoes++;

      const de = somarDias(serie.data, -5);
      const passadoAntes = expandir(serie, excecoes, de, somarDias(ate, 5))
        .filter((o) => o.dataOriginal < hoje && o.data < hoje)
        .map(chaveDe);
      const depois = new Set(depoisDo(plano, serie, excecoes, de, somarDias(ate, 5)).map((o) => chaveDe({ ...o, dataOriginal: "" })));
      for (const o of passadoAntes) {
        expect(depois.has(o.replace(/^[^>]*>/, ">")), `${ctx}\nsumiu: ${o}`).toBe(true);
      }
      // Registro do passado não se move nem muda de dia.
      if ("registros" in plano) {
        for (const a of plano.registros) {
          const k = a.acao === "mover" ? a.de : a.dataOcorrencia;
          const movida = excecoes.find((e) => e.dataOriginal === k)?.movida;
          if (!movida) expect(k >= hoje, `${ctx}\najuste: ${JSON.stringify(a)}`).toBe(true);
          if (a.acao !== "remover") expect(a.dataDosPontos <= hoje, ctx).toBe(true);
        }
      }
    }
    expect(divisoes).toBeGreaterThan(50);
  });

  it("'seguintes' a partir do futuro: cada ocorrência anda exatamente delta dias, nada antes de hoje e sem sobreposição (diária e semanal), 200 sorteios", () => {
    const r = aleatorio(31);
    let n = 0;
    let comJanela = 0;
    while (n < 200) {
      const { serie, datas, ate } = serieSorteada(r);
      const regra = serie.recorrencia!;
      if (regra.frequencia !== "diaria" && !(regra.frequencia === "semanal" && regra.intervalo === 1)) continue;
      n++;
      const chave = datas[r.int(1, datas.length - 1)]!;
      const delta = r.int(-6, 6);
      const hoje = somarDias(serie.data, -1);
      const plano = planejarEdicao(serie, [], [], { escopo: "seguintes", dataOcorrencia: chave }, { data: somarDias(chave, delta) }, hoje);
      if (delta === 0) {
        expect(plano.acao).toBe("nada");
        continue;
      }
      const fim = somarDias(ate, 10);
      const todas = datasDaSerie(serie.data, regra, { ate: fim });
      // A parte nova: as seguintes andam delta, e as que cairiam antes de hoje saem.
      const novas = todas.filter((d) => d >= chave).map((d) => somarDias(d, delta)).filter((d) => d >= hoje);
      // A parte antiga termina na véspera do início da nova (o menor entre a escolhida e
      // o início novo): o que caía nessa janela some.
      const inicioNovo = novas[0] ?? chave;
      const antigas = todas.filter((d) => d < chave && d < inicioNovo);
      if (antigas.length < todas.filter((d) => d < chave).length) comJanela++;
      const esperado = [...antigas, ...novas].filter((d) => d <= somarDias(ate, 3)).sort();
      const obtido = depoisDo(plano, serie, [], somarDias(serie.data, -10), fim)
        .map((o) => o.data)
        .filter((d) => d <= somarDias(ate, 3))
        .sort();
      const ctx = JSON.stringify({ regra, inicio: serie.data, chave, delta });
      expect(obtido, ctx).toEqual(esperado);
      expect(obtido.every((d) => d >= hoje), ctx).toBe(true);
      expect(new Set(obtido).size, `${ctx}\ndia duplicado`).toBe(obtido.length);
    }
    expect(comJanela).toBeGreaterThan(20);
  });
});
