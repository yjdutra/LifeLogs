import { describe, expect, it } from "vitest";
import {
  dataEfetiva,
  datasDaSerie,
  type Excecao,
  expandirOcorrencias,
  type ItemDeAgenda,
  type Ocorrencia,
  type PlanoDeEdicao,
  planejarEdicao,
  type RegistroDeOcorrencia,
} from "../../src/dominio/agenda/index.js";
import { type DataCivil, diasNoMes, somarDias } from "../../src/dominio/datas/index.js";
import { excecao, item } from "./apoio.js";
import { type Aleatorio, aleatorio, regraAleatoria } from "./gerador.js";

/**
 * Revisão do qa (2ª rodada, 2026-12-02): invariantes das regras B e C sobre o plano
 * APLICADO (como a camada de banco faria), com séries sorteadas.
 * - o passado (dia < hoje) fica exatamente como era: nada some e NADA NOVO aparece;
 * - a ocorrência escolhida cai na data pedida (C: "`data` é a nova data DA OCORRÊNCIA");
 * - registro nunca some, nunca vai para o futuro e cai onde o plano diz;
 * - "vezes" conserva o total de ocorrências.
 */

const SP = "America/Sao_Paulo";

/** O que o banco teria depois do plano: cada série com as suas exceções. */
interface Serie {
  rotulo: "mesma" | "intermediaria" | "nova";
  item: ItemDeAgenda;
  excecoes: Excecao[];
}

function aplicar(plano: PlanoDeEdicao, item: ItemDeAgenda, excecoes: readonly Excecao[]): Serie[] {
  switch (plano.acao) {
    case "nada":
      return [{ rotulo: "mesma", item, excecoes: [...excecoes] }];
    case "gravarExcecao":
      return [
        {
          rotulo: "mesma",
          item,
          excecoes: [...excecoes.filter((e) => e.dataOriginal !== plano.excecao.dataOriginal), plano.excecao],
        },
      ];
    case "removerExcecao":
      return [{ rotulo: "mesma", item, excecoes: excecoes.filter((e) => e.dataOriginal !== plano.dataOriginal) }];
    case "atualizarItem":
      return [
        {
          rotulo: "mesma",
          item: plano.item,
          excecoes: [
            ...excecoes.filter((e) => !plano.excecoesRemovidas.includes(e.dataOriginal)),
            ...plano.excecoesGravadas,
          ],
        },
      ];
    case "dividirSerie": {
      const series: Serie[] = [];
      if (!plano.originalFicouVazia) {
        series.push({
          rotulo: "mesma",
          item: plano.original,
          excecoes: [
            ...excecoes.filter((e) => !plano.excecoesRemovidasDaOriginal.includes(e.dataOriginal)),
            ...plano.excecoesGravadasNaOriginal,
          ],
        });
      }
      if (plano.intermediaria) {
        series.push({
          rotulo: "intermediaria",
          item: { ...plano.intermediaria.item, id: "meio" },
          excecoes: plano.intermediaria.excecoes,
        });
      }
      series.push({ rotulo: "nova", item: { ...plano.nova, id: "nova" }, excecoes: plano.excecoesDaNova });
      return series;
    }
  }
}

const expandirTudo = (series: Serie[], de: DataCivil, ate: DataCivil): Ocorrencia[] =>
  series.flatMap((s) => expandirOcorrencias(s.item, s.excecoes, de, ate, SP));

/** Dia e hora, sem identidade nem texto (texto muda no passado em "todas", por B). */
const lugar = (o: Ocorrencia) => `${o.data}@${o.horaInicio}`;

function serieSorteada(r: Aleatorio) {
  for (;;) {
    const { inicio, regra } = regraAleatoria(r);
    const serie = item({ data: inicio, recorrencia: regra });
    const datas = datasDaSerie(inicio, regra, { ate: somarDias(inicio, 500) });
    if (datas.length >= 4 && datas[0] === inicio) return { serie, datas };
  }
}

function excecoesSorteadas(r: Aleatorio, datas: DataCivil[], poupar: DataCivil): Excecao[] {
  return datas.flatMap((d): Excecao[] => {
    if (d === poupar || r.proximo() > 0.2) return [];
    return r.proximo() < 0.5
      ? [excecao({ dataOriginal: d, cancelada: true })]
      : [excecao({ dataOriginal: d, titulo: `Renomeada ${d}` })];
  });
}

const multiconjunto = (xs: string[]) => [...xs].sort();

describe("regra B: o passado fica exatamente como era (nada some, nada nasce)", () => {
  it(
    "mudar a data em 'todas'/'seguintes' (para hoje ou depois) não cria ocorrência em dia passado, 300 sorteios",
    () => {
      const r = aleatorio(4242);
      let casos = 0;
      for (let n = 0; n < 300; n++) {
        const { serie, datas } = serieSorteada(r);
        const hoje = datas[r.int(1, datas.length - 2)]!;
        const futuras = datas.filter((d) => d >= hoje);
        const chave = r.escolher(futuras);
        const excecoes = excecoesSorteadas(r, datas, chave);
        // A data pedida é hoje ou depois: o passado não tem por que mudar.
        const data = somarDias(chave, r.int(-6, 6));
        if (data < hoje) continue;
        const escopo = r.proximo() < 0.5 ? ("todas" as const) : ("seguintes" as const);
        let plano: PlanoDeEdicao;
        try {
          plano = planejarEdicao(serie, excecoes, [], { escopo, dataOcorrencia: chave }, { data }, hoje);
        } catch {
          continue; // recusas previstas (a cada N semanas espalhada)
        }
        casos++;
        const de = somarDias(serie.data, -10);
        const ontem = somarDias(hoje, -1);
        const antes = expandirOcorrencias(serie, excecoes, de, ontem, SP).filter((o) => o.data < hoje).map(lugar);
        const depois = expandirTudo(aplicar(plano, serie, excecoes), de, ontem)
          .filter((o) => o.data < hoje)
          .map(lugar);
        const ctx = JSON.stringify({ inicio: serie.data, regra: serie.recorrencia, hoje, chave, data, escopo });
        expect(multiconjunto(depois), ctx).toEqual(multiconjunto(antes));
      }
      expect(casos).toBeGreaterThan(100);
    },
  );

  const diaria = item({ data: "2026-11-01", recorrencia: { frequencia: "diaria", intervalo: 1, fim: { tipo: "nunca" } } });
  const hoje = "2026-12-02";

  it("'todas' arrastando 05/12 → 03/12 numa diária em andamento: a série nova não começa em 30/11", () => {
    // Nada nasce antes de hoje: 02/12 → 30/11 e 03/12 → 01/12 são descartadas; a nova
    // começa hoje (04/12 → 02/12) e a antiga termina ontem.
    const plano = planejarEdicao(diaria, [], [], { escopo: "todas", dataOcorrencia: "2026-12-05" }, { data: "2026-12-03" }, hoje);
    const passado = expandirTudo(aplicar(plano, diaria, []), "2026-11-29", "2026-12-01").map(lugar);
    expect(passado).toEqual(["2026-11-29@480", "2026-11-30@480", "2026-12-01@480"]);
  });

  it("'todas' em série que ainda não começou (05/12) arrastada para 30/11: nada nasce no passado", () => {
    // Padrão do tech lead: o que o deslocamento jogaria antes de hoje é descartado.
    const futura = item({ data: "2026-12-05", recorrencia: { frequencia: "diaria", intervalo: 1, fim: { tipo: "nunca" } } });
    const plano = planejarEdicao(futura, [], [], { escopo: "todas", dataOcorrencia: "2026-12-05" }, { data: "2026-11-30" }, hoje);
    const passado = expandirTudo(aplicar(plano, futura, []), "2026-11-25", "2026-12-01");
    expect(passado.map(lugar)).toEqual([]);
  });

  it("controle: o mesmo arrasto só para a frente não mexe no passado", () => {
    const plano = planejarEdicao(diaria, [], [], { escopo: "todas", dataOcorrencia: "2026-12-05" }, { data: "2026-12-07" }, hoje);
    const passado = expandirTudo(aplicar(plano, diaria, []), "2026-11-29", "2026-12-01").map(lugar);
    expect(passado).toEqual(["2026-11-29@480", "2026-11-30@480", "2026-12-01@480"]);
  });
});

describe("regra B, forma forte: o passado é IGUAL e o futuro não duplica", () => {
  /** Exceções com os três tipos, inclusive movidas para o passado ou o futuro. */
  function excecoesComMovidas(r: Aleatorio, datas: DataCivil[]): Excecao[] {
    return datas.flatMap((d): Excecao[] => {
      if (r.proximo() > 0.25) return [];
      const tipo = r.int(0, 2);
      if (tipo === 0) return [excecao({ dataOriginal: d, cancelada: true })];
      if (tipo === 1) return [excecao({ dataOriginal: d, titulo: `Renomeada ${d}` })];
      return [excecao({ dataOriginal: d, movida: { data: somarDias(d, r.int(-4, 4)), horaInicio: 600, duracaoMinutos: 30 } })];
    });
  }

  /** Lugar completo (dia, hora e duração): o passado não pode mudar em nada disso. */
  const lugarCompleto = (o: Ocorrencia) => `${o.data}@${o.horaInicio}+${o.duracaoMinutos}/${o.duracaoDias}`;

  it("qualquer edição em 'seguintes'/'todas': ocorrências passadas iguais (multiconjunto) e nenhuma data futura repetida, 600 sorteios", () => {
    const r = aleatorio(20261202);
    let casos = 0;
    let recusas = 0;
    for (let n = 0; n < 600; n++) {
      const { serie, datas } = serieSorteada(r);
      const hoje = datas[r.int(1, datas.length - 2)]!;
      const chave = r.escolher(datas);
      const excecoes = excecoesComMovidas(r, datas);
      const vivas = datas.filter((d) => dataEfetiva(serie, excecoes, d) !== null);
      const registros: RegistroDeOcorrencia[] = vivas
        .filter((d) => dataEfetiva(serie, excecoes, d)! <= hoje && r.proximo() < 0.3)
        .map((d) => ({ dataOcorrencia: d, resultado: "concluida" }));
      if (dataEfetiva(serie, excecoes, chave) === null) continue;
      const sorteio = r.int(0, 5);
      const mudancas =
        sorteio === 0
          ? { data: somarDias(chave, r.int(-8, 8)) }
          : sorteio === 1
            ? { data: somarDias(chave, r.int(-8, 8)), horaInicio: r.int(0, 1439), titulo: "Nova" }
            : sorteio === 2
              ? { recorrencia: regraAleatoria(r).regra }
              : sorteio === 3
                ? { recorrencia: null, data: somarDias(chave, r.int(-3, 3)) }
                : sorteio === 4
                  ? { horaInicio: r.int(0, 1439) }
                  : { titulo: "Nova", descricao: "Outra" };
      const escopo = r.proximo() < 0.5 ? ("todas" as const) : ("seguintes" as const);
      const ctx = JSON.stringify({ inicio: serie.data, regra: serie.recorrencia, hoje, chave, escopo, mudancas, excecoes, registros });
      let plano: PlanoDeEdicao;
      try {
        plano = planejarEdicao(serie, excecoes, registros, { escopo, dataOcorrencia: chave }, mudancas, hoje);
      } catch (e) {
        expect((e as { statusCode?: number }).statusCode, ctx).toBe(422);
        recusas++;
        continue;
      }
      casos++;
      const series = aplicar(plano, serie, excecoes);
      const de = somarDias(serie.data, -15);
      const ontem = somarDias(hoje, -1);
      const antes = expandirOcorrencias(serie, excecoes, de, ontem, SP).filter((o) => o.data < hoje).map(lugarCompleto);
      const depois = expandirTudo(series, de, ontem).filter((o) => o.data < hoje).map(lugarCompleto);
      expect(multiconjunto(depois), `${ctx}\npassado mudou`).toEqual(multiconjunto(antes));

      // Futuro: as datas que a(s) regra(s) dão (sem as movidas, que o usuário pôs onde quis)
      // aparecem uma vez só, somando todos os pedaços.
      const futuras = expandirTudo(series, hoje, somarDias(hoje, 400))
        .filter((o) => !o.movida && o.data >= hoje)
        .map((o) => o.data);
      const repetidas = futuras.filter((d, i) => futuras.indexOf(d) !== i);
      expect(repetidas, `${ctx}\nfuturo duplicado`).toEqual([]);
    }
    expect(casos).toBeGreaterThan(300);
    expect(recusas).toBeGreaterThan(0);
  });
});

describe("regra C: a ocorrência escolhida cai na data pedida", () => {
  const ocorrenciasEm = (plano: PlanoDeEdicao, serie: ItemDeAgenda, d: DataCivil) =>
    expandirTudo(aplicar(plano, serie, []), d, d).filter((o) => o.data === d);

  it("'seguintes' a partir de hoje ou depois, séries mensais sorteadas: sempre cai, 200 casos", () => {
    const r = aleatorio(9001);
    let casos = 0;
    for (let n = 0; n < 50000 && casos < 200; n++) {
      const { serie, datas } = serieSorteada(r);
      if (!serie.recorrencia!.frequencia.startsWith("mensal")) continue;
      const hoje = datas[r.int(0, datas.length - 2)]!;
      const chave = r.escolher(datas.filter((d) => d >= hoje));
      const data = somarDias(chave, r.int(1, 6));
      const plano = planejarEdicao(serie, [], [], { escopo: "seguintes", dataOcorrencia: chave }, { data }, hoje);
      casos++;
      const ctx = JSON.stringify({ inicio: serie.data, regra: serie.recorrencia, hoje, chave, data });
      expect(ocorrenciasEm(plano, serie, data).length, ctx).toBeGreaterThan(0);
    }
    expect(casos).toBe(200);
  });

  it("'todas' com a escolhida depois da 1ª futura, séries mensais sorteadas: cai na data pedida", () => {
    const r = aleatorio(9002);
    for (let n = 0; n < 5000; n++) {
      const { serie, datas } = serieSorteada(r);
      if (!serie.recorrencia!.frequencia.startsWith("mensal")) continue;
      const hoje = datas[r.int(0, datas.length - 3)]!;
      const futuras = datas.filter((d) => d >= hoje);
      if (futuras.length < 2) continue;
      const chave = futuras[r.int(1, futuras.length - 1)]!;
      const data = somarDias(chave, r.int(1, 6));
      const plano = planejarEdicao(serie, [], [], { escopo: "todas", dataOcorrencia: chave }, { data }, hoje);
      const ctx = JSON.stringify({ inicio: serie.data, regra: serie.recorrencia, hoje, chave, data });
      expect(ocorrenciasEm(plano, serie, data).length, ctx).toBeGreaterThan(0);
    }
  });

  it("'todas', 2ª terça: arrastar a de 12/01/2027 para domingo 17/01 deixa a escolhida em 17/01", () => {
    // Âncora = a escolhida: 17/01 é o 3º domingo, então a regra vira "3º domingo".
    const tercas = item({
      data: "2026-10-13",
      recorrencia: { frequencia: "mensalSemana", intervalo: 1, semanaDoMes: 2, diaDaSemana: 2, fim: { tipo: "nunca" } },
    });
    const plano = planejarEdicao(tercas, [], [], { escopo: "todas", dataOcorrencia: "2027-01-12" }, { data: "2027-01-17" }, "2026-12-02");
    const janeiro = expandirTudo(aplicar(plano, tercas, []), "2027-01-01", "2027-01-31").map((o) => o.data);
    expect(janeiro).toEqual(["2027-01-17"]);
  });

  it("'todas', todo dia 30: arrastar a de 30/11 (passado) para 01/12 vira 'todo dia 1', não 'dia 31'", () => {
    // Âncora = a escolhida (30/11 → 01/12), não a 1ª futura (30/12 + 1 = 31/12).
    const dia30 = item({ data: "2026-10-30", recorrencia: { frequencia: "mensalDia", intervalo: 1, diaDoMes: 30, fim: { tipo: "nunca" } } });
    const plano = planejarEdicao(dia30, [], [], { escopo: "todas", dataOcorrencia: "2026-11-30" }, { data: "2026-12-01" }, "2026-12-02");
    expect(plano.acao).toBe("dividirSerie");
    if (plano.acao !== "dividirSerie") return;
    expect(plano.nova.recorrencia).toMatchObject({ frequencia: "mensalDia", diaDoMes: 1 });
  });
});

describe("perdas por meses sem o dia (aceitas, mas avisadas)", () => {
  it("'todas', todo dia 1 até 01/07 arrastada para 31/01: perde só os meses sem dia 31 e devolve as exceções que não acompanharam", () => {
    // Decisão do tech lead (2ª revisão): "dia 31" pula fevereiro, abril e junho. Cada
    // ocorrência vai para o mesmo mês (01/05 → 31/05, com o cancelamento); a de 01/06,
    // com o título "Prova", não tem para onde ir e volta em `excecoesDescartadas`.
    const dia1 = item({
      data: "2027-01-01",
      recorrencia: { frequencia: "mensalDia", intervalo: 1, diaDoMes: 1, fim: { tipo: "ate", data: "2027-07-01" } },
    });
    const prova = excecao({ dataOriginal: "2027-06-01", titulo: "Prova" });
    const excecoes = [excecao({ dataOriginal: "2027-05-01", cancelada: true }), prova];
    const plano = planejarEdicao(dia1, excecoes, [], { escopo: "todas", dataOcorrencia: "2027-01-01" }, { data: "2027-01-31" }, "2026-12-02");
    const depois = expandirTudo(aplicar(plano, dia1, excecoes), "2027-01-01", "2027-12-31");
    expect(depois.map((o) => o.data)).toEqual(["2027-01-31", "2027-03-31", "2027-07-31"]);
    expect(plano.acao).toBe("atualizarItem");
    if (plano.acao !== "atualizarItem") return;
    expect(plano.item.recorrencia).toMatchObject({ diaDoMes: 31, fim: { tipo: "ate", data: "2027-07-31" } });
    expect(plano.excecoesDescartadas).toEqual([prova]);
  });

  it("sem perda, nada é descartado: todo dia 10 arrastado para o dia 12 leva as exceções", () => {
    const dia10 = item({ data: "2027-01-10", recorrencia: { frequencia: "mensalDia", intervalo: 1, diaDoMes: 10, fim: { tipo: "nunca" } } });
    const excecoes = [excecao({ dataOriginal: "2027-06-10", titulo: "Prova" })];
    const plano = planejarEdicao(dia10, excecoes, [], { escopo: "todas", dataOcorrencia: "2027-03-10" }, { data: "2027-03-12" }, "2026-12-02");
    expect(plano.acao).toBe("atualizarItem");
    if (plano.acao !== "atualizarItem") return;
    expect(plano.excecoesDescartadas).toEqual([]);
    expect(plano.excecoesGravadas).toEqual([excecao({ dataOriginal: "2027-06-12", titulo: "Prova" })]);
  });
});

describe("registros e contagem sobre o plano aplicado", () => {
  it("registro nunca some, nunca vai para o futuro e cai onde o plano diz, 400 sorteios", () => {
    const r = aleatorio(777);
    let movidos = 0;
    for (let n = 0; n < 400; n++) {
      const { serie, datas } = serieSorteada(r);
      const hoje = datas[r.int(1, datas.length - 1)]!;
      const chave = r.escolher(datas);
      const excecoes = excecoesSorteadas(r, datas, chave);
      const registros: RegistroDeOcorrencia[] = datas
        .filter((d) => d <= hoje && !excecoes.some((e) => e.dataOriginal === d && e.cancelada))
        .filter(() => r.proximo() < 0.4)
        .map((d) => ({ dataOcorrencia: d, resultado: "concluida" }));
      const sorteio = r.int(0, 3);
      const mudancas =
        sorteio === 0
          ? { data: somarDias(chave, r.int(-4, 4)) }
          : sorteio === 1
            ? { data: somarDias(chave, r.int(-4, 4)), titulo: "Nova", horaInicio: r.int(0, 1439) }
            : sorteio === 2
              ? { recorrencia: regraAleatoria(r).regra, titulo: "Nova" }
              : { horaInicio: r.int(0, 1439) };
      const escopo = r.escolher(["esta", "seguintes", "todas"] as const);
      const ctx = JSON.stringify({ inicio: serie.data, regra: serie.recorrencia, hoje, chave, escopo, mudancas, registros });
      let plano: PlanoDeEdicao;
      try {
        plano = planejarEdicao(serie, excecoes, registros, { escopo, dataOcorrencia: chave }, mudancas, hoje);
      } catch (e) {
        expect((e as { statusCode?: number }).statusCode, ctx).toBe(422);
        continue;
      }
      const series = aplicar(plano, serie, excecoes);
      const ajustes = "registros" in plano ? plano.registros : [];
      const ocupados = new Set<string>();
      for (const reg of registros) {
        const antes = dataEfetiva(serie, excecoes, reg.dataOcorrencia)!;
        const a = ajustes.find((x) => (x.acao === "mover" ? x.de : x.dataOcorrencia) === reg.dataOcorrencia);
        expect(a?.acao, ctx).not.toBe("remover");
        const rotulo = a?.acao === "mover" ? a.serie : "mesma";
        const chaveDepois = a?.acao === "mover" ? a.para : reg.dataOcorrencia;
        const destino = series.find((s) => s.rotulo === rotulo);
        expect(destino, `${ctx}\nsérie ${rotulo} não existe`).toBeDefined();
        const cai = dataEfetiva(destino!.item, destino!.excecoes, chaveDepois);
        // A ocorrência registrada existe no destino, no dia dos pontos, e não no futuro.
        expect(cai, `${ctx}\nsumiu: ${reg.dataOcorrencia}`).not.toBeNull();
        const dataDosPontos = a && a.acao !== "remover" ? a.dataDosPontos : antes;
        expect(cai, ctx).toBe(dataDosPontos);
        expect(cai! <= hoje || cai === antes, ctx).toBe(true);
        // Unique (item_id, data_ocorrencia) no destino.
        const k = `${rotulo}|${chaveDepois}`;
        expect(ocupados.has(k), ctx).toBe(false);
        ocupados.add(k);
        if (a) movidos++;
      }
    }
    expect(movidos).toBeGreaterThan(10);
  });

  it("'vezes': mudar a data para a frente conserva o total de ocorrências (somando os pedaços), 200 sorteios", () => {
    // Para a frente nada cai antes de hoje nem na janela de sobreposição. Ficam de fora
    // as mensais que podem ganhar ou perder meses ("dia 29–31", "Nª semana").
    const r = aleatorio(31337);
    let casos = 0;
    for (let n = 0; n < 50000 && casos < 200; n++) {
      const { serie, datas } = serieSorteada(r);
      const regra = serie.recorrencia!;
      if (regra.fim.tipo !== "vezes" || regra.frequencia === "mensalSemana") continue;
      const hoje = r.escolher(datas);
      const chave = r.escolher(datas);
      const data = somarDias(chave, r.int(0, 6));
      if (regra.frequencia === "mensalDia" && (regra.diaDoMes > 28 || Number(data.slice(8)) > 28)) continue;
      const escopo = r.proximo() < 0.5 ? ("todas" as const) : ("seguintes" as const);
      let plano: PlanoDeEdicao;
      try {
        plano = planejarEdicao(serie, [], [], { escopo, dataOcorrencia: chave }, { data }, hoje);
      } catch {
        continue;
      }
      casos++;
      // "vezes" ≤ 40 e intervalo ≤ 12 meses: 60 anos cobrem a série inteira.
      const ate = somarDias(serie.data, 365 * 60);
      const total = (s: Serie) =>
        s.item.recorrencia ? datasDaSerie(s.item.data, s.item.recorrencia, { ate }).length : 1;
      const depois = aplicar(plano, serie, []).reduce((soma, s) => soma + total(s), 0);
      const ctx = JSON.stringify({ inicio: serie.data, regra, hoje, chave, data, escopo });
      expect(depois, ctx).toBe(datasDaSerie(serie.data, regra, { ate }).length);
    }
    expect(casos).toBe(200);
  });

  it("'vezes' em série que ainda não começou: arrastar para trás OU para a frente conserva o total, 600 sorteios", () => {
    // Revisão final do qa: o teste acima ficou só "para a frente". Para trás, a contagem
    // só pode cair pelo que as decisões permitem (antes de hoje, janela de "seguintes",
    // mês sem o dia). Com hoje 40 dias antes do início e só "todas" quando a data volta,
    // nada disso acontece: o total tem de ser o mesmo, inclusive na "Nª semana".
    const r = aleatorio(4401);
    let casos = 0;
    let paraTras = 0;
    for (let n = 0; n < 50000 && casos < 600; n++) {
      const { inicio, regra } = regraAleatoria(r);
      if (regra.fim.tipo !== "vezes") continue;
      const serie = item({ data: inicio, recorrencia: regra });
      const ate = somarDias(inicio, 365 * 60);
      const datas = datasDaSerie(inicio, regra, { ate });
      if (datas.length < 2 || datas[0] !== inicio) continue;
      const chave = r.escolher(datas);
      const data = somarDias(chave, r.int(-6, 6));
      const dia = Number(data.slice(8));
      // Mês sem o dia (perda aceita): "dia 29–31", 5ª semana, ou virar 5ª semana.
      if (regra.frequencia === "mensalDia" && (regra.diaDoMes > 28 || dia > 28)) continue;
      if (regra.frequencia === "mensalSemana" && regra.semanaDoMes !== -1 && (regra.semanaDoMes === 5 || dia > 28)) continue;
      if (regra.frequencia === "mensalSemana" && regra.semanaDoMes === -1 && dia + 7 <= diasNoMes(Number(data.slice(0, 4)), Number(data.slice(5, 7)))) continue;
      const escopo = data < chave ? ("todas" as const) : r.escolher(["todas", "seguintes"] as const);
      let plano: PlanoDeEdicao;
      try {
        plano = planejarEdicao(serie, [], [], { escopo, dataOcorrencia: chave }, { data }, somarDias(inicio, -40));
      } catch {
        continue; // a cada N semanas espalhada (recusa prevista)
      }
      casos++;
      if (data < chave) paraTras++;
      const total = (s: Serie) => (s.item.recorrencia ? datasDaSerie(s.item.data, s.item.recorrencia, { ate }).length : 1);
      const depois = aplicar(plano, serie, []).reduce((soma, s) => soma + total(s), 0);
      expect(depois, JSON.stringify({ inicio, regra, chave, data, escopo })).toBe(datas.length);
    }
    expect(casos).toBe(600);
    expect(paraTras).toBeGreaterThan(150);
  });

  it("'vezes' para trás: as que cairiam antes de hoje são descartadas e saem da contagem", () => {
    // 10 vezes desde 25/11 (até 04/12); hoje 02/12; arrastar 04/12 → 02/12 (todas):
    // 02/12 → 30/11 e 03/12 → 01/12 são descartadas; 04/12 → 02/12 é a única da nova.
    const dez = item({ data: "2026-11-25", recorrencia: { frequencia: "diaria", intervalo: 1, fim: { tipo: "vezes", vezes: 10 } } });
    const plano = planejarEdicao(dez, [], [], { escopo: "todas", dataOcorrencia: "2026-12-04" }, { data: "2026-12-02" }, "2026-12-02");
    expect(plano.acao).toBe("dividirSerie");
    if (plano.acao !== "dividirSerie") return;
    expect(plano.original.recorrencia?.fim).toEqual({ tipo: "ate", data: "2026-12-01" });
    expect(plano.nova).toMatchObject({ data: "2026-12-02", recorrencia: { fim: { tipo: "vezes", vezes: 1 } } });
    const todas = expandirTudo(aplicar(plano, dez, []), "2026-11-20", "2026-12-31").map((o) => o.data);
    expect(todas).toEqual([
      "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02",
    ]);
  });
});
