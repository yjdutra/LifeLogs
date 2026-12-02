import { describe, expect, it } from "vitest";
import {
  datasDaSerie,
  ehDataDaSerie,
  expandirOcorrencias,
  primeiraDataDaSerie,
  prepararItem,
  type RegraDeRecorrencia,
  regrasIguais,
  ultimaDataDaSerie,
} from "../../src/dominio/agenda/index.js";
import {
  anoMes,
  type DataCivil,
  type DiaDaSemana,
  dataLocal,
  diaDaSemana,
  diasEntre,
  diasNoMes,
  instanteLocal,
  minutosLocais,
  segundaDaSemana,
  somarDias,
} from "../../src/dominio/datas/index.js";
import { item } from "./apoio.js";
import { aleatorio, regraAleatoria } from "./gerador.js";

/**
 * Propriedades da recorrência, com laços sobre regras sorteadas (semente fixa: falha
 * reproduzível). O oráculo abaixo diz se um dia é da regra olhando só a definição,
 * dia a dia, sem os atalhos de período de `datasDaSerie`.
 */

const NY = "America/New_York";
const SP = "America/Sao_Paulo";

function mesesEntre(a: DataCivil, b: DataCivil): number {
  const x = anoMes(a);
  const y = anoMes(b);
  return (y.ano - x.ano) * 12 + (y.mes - x.mes);
}

/** O dia casa com a regra (sem olhar o fim)? */
function casa(inicio: DataCivil, regra: RegraDeRecorrencia, d: DataCivil): boolean {
  if (d < inicio) return false;
  const { dia, ano, mes } = anoMes(d);
  switch (regra.frequencia) {
    case "diaria":
      return diasEntre(inicio, d) % regra.intervalo === 0;
    case "semanal": {
      const semanas = diasEntre(segundaDaSemana(inicio), segundaDaSemana(d)) / 7;
      return regra.diasDaSemana.includes(diaDaSemana(d)) && semanas % regra.intervalo === 0;
    }
    case "mensalDia":
      return dia === regra.diaDoMes && mesesEntre(inicio, d) % regra.intervalo === 0;
    case "mensalSemana": {
      if (diaDaSemana(d) !== regra.diaDaSemana) return false;
      if (mesesEntre(inicio, d) % regra.intervalo !== 0) return false;
      if (regra.semanaDoMes === -1) return dia + 7 > diasNoMes(ano, mes);
      return Math.ceil(dia / 7) === regra.semanaDoMes;
    }
  }
}

/** Todas as datas da regra até `ate`, aplicando o fim, dia a dia. */
function oraculo(inicio: DataCivil, regra: RegraDeRecorrencia, ate: DataCivil): DataCivil[] {
  const datas: DataCivil[] = [];
  const limite = regra.fim.tipo === "ate" && regra.fim.data < ate ? regra.fim.data : ate;
  for (let d = inicio; d <= limite; d = somarDias(d, 1)) {
    if (!casa(inicio, regra, d)) continue;
    datas.push(d);
    if (regra.fim.tipo === "vezes" && datas.length === regra.fim.vezes) break;
  }
  return datas;
}

describe("recorrência: propriedades contra o oráculo dia a dia", () => {
  it("datasDaSerie = oráculo, para 400 regras sorteadas (todos os tipos e fins)", () => {
    const r = aleatorio(20261202);
    for (let i = 0; i < 400; i++) {
      const { inicio, regra } = regraAleatoria(r);
      const ate = somarDias(inicio, 3 * 366);
      const contexto = JSON.stringify({ inicio, regra });
      expect(datasDaSerie(inicio, regra, { ate }), contexto).toEqual(oraculo(inicio, regra, ate));
    }
  });

  it("qualquer janela [desde, ate] é o recorte da lista inteira (inclusive com 'vezes')", () => {
    const r = aleatorio(7);
    for (let i = 0; i < 300; i++) {
      const { inicio, regra } = regraAleatoria(r);
      const fimDoTeste = somarDias(inicio, 2 * 366);
      const todas = datasDaSerie(inicio, regra, { ate: fimDoTeste });
      const desde = somarDias(inicio, r.int(-40, 600));
      const ate = somarDias(desde, r.int(0, 200));
      const janela = datasDaSerie(inicio, regra, { desde, ate: ate > fimDoTeste ? fimDoTeste : ate });
      const esperado = todas.filter((d) => d >= desde && d <= ate);
      expect(janela, JSON.stringify({ inicio, regra, desde, ate })).toEqual(esperado);
    }
  });

  it("ehDataDaSerie bate com a lista; datas em ordem, sem repetir", () => {
    const r = aleatorio(99);
    for (let i = 0; i < 120; i++) {
      const { inicio, regra } = regraAleatoria(r);
      const ate = somarDias(inicio, 400);
      const todas = datasDaSerie(inicio, regra, { ate });
      const conjunto = new Set(todas);
      expect(conjunto.size).toBe(todas.length);
      expect([...todas].sort()).toEqual(todas);
      for (let d = somarDias(inicio, -3); d <= ate; d = somarDias(d, r.int(1, 9))) {
        expect(ehDataDaSerie(inicio, regra, d), JSON.stringify({ inicio, regra, d })).toBe(conjunto.has(d));
      }
    }
  });

  it("'vezes' gera exatamente N datas e a última é a N-ésima", () => {
    const r = aleatorio(4242);
    for (let i = 0; i < 150; i++) {
      const { inicio, regra: base } = regraAleatoria(r);
      const vezes = r.int(1, 30);
      const regra = { ...base, fim: { tipo: "vezes", vezes } } as RegraDeRecorrencia;
      // Horizonte do próprio domínio (100 anos): "5ª sexta a cada 12 meses" × 20 passa de
      // 70 anos, e a janela de 40 falhava com outras sementes (revisão final do qa).
      const datas = datasDaSerie(inicio, regra, { ate: somarDias(inicio, 366 * 100) });
      if (primeiraDataDaSerie(inicio, regra) === null) continue;
      expect(datas.length, JSON.stringify({ inicio, regra })).toBe(vezes);
      expect(ultimaDataDaSerie(inicio, regra)).toBe(datas.at(-1));
    }
  });
});

describe("recorrência: casos de calendário", () => {
  it("série que começa num dia que a regra não gera: prepararItem leva ao 1º dia da regra", () => {
    const r = aleatorio(31337);
    for (let i = 0; i < 150; i++) {
      const { inicio, regra } = regraAleatoria(r);
      const primeira = primeiraDataDaSerie(inicio, regra);
      if (primeira === null) continue;
      const { id: _id, ...semId } = item({ data: inicio, recorrencia: regra });
      const pronto = prepararItem(semId) as typeof semId & { recorrencia: RegraDeRecorrencia };
      expect(pronto.data).toBe(primeira);
      // Mover o início para a primeira data não muda a série (mesmas datas, mesmo alinhamento).
      const ate = somarDias(inicio, 500);
      expect(datasDaSerie(pronto.data, pronto.recorrencia, { ate })).toEqual(
        datasDaSerie(inicio, regra, { ate }),
      );
    }
  });

  it("29/02 todo mês: só fevereiro dos bissextos tem 29 e os outros meses seguem", () => {
    const regra: RegraDeRecorrencia = { frequencia: "mensalDia", intervalo: 1, diaDoMes: 29, fim: { tipo: "nunca" } };
    const datas = datasDaSerie("2027-01-01", regra, { ate: "2029-03-31" });
    expect(datas.filter((d) => d.slice(5, 7) === "02")).toEqual(["2028-02-29"]);
    expect(datas).toHaveLength(25); // 27 meses, menos fev/2027 e fev/2029
  });

  it("anual a partir de 29/02/2024 cai só em 2028, 2032…", () => {
    const regra: RegraDeRecorrencia = { frequencia: "mensalDia", intervalo: 12, diaDoMes: 29, fim: { tipo: "vezes", vezes: 3 } };
    expect(datasDaSerie("2024-02-29", regra, { ate: "2040-12-31" })).toEqual([
      "2024-02-29",
      "2028-02-29",
      "2032-02-29",
    ]);
  });

  it("virada de ano: semanal no domingo, diária a cada 3, última sexta e 'a cada 2 meses'", () => {
    const domingo: RegraDeRecorrencia = { frequencia: "semanal", intervalo: 1, diasDaSemana: [0], fim: { tipo: "nunca" } };
    expect(datasDaSerie("2026-12-25", domingo, { ate: "2027-01-10" })).toEqual([
      "2026-12-27",
      "2027-01-03",
      "2027-01-10",
    ]);
    const tresEmTres: RegraDeRecorrencia = { frequencia: "diaria", intervalo: 3, fim: { tipo: "nunca" } };
    expect(datasDaSerie("2026-12-29", tresEmTres, { ate: "2027-01-05" })).toEqual([
      "2026-12-29",
      "2027-01-01",
      "2027-01-04",
    ]);
    const ultimaSexta: RegraDeRecorrencia = {
      frequencia: "mensalSemana",
      intervalo: 1,
      semanaDoMes: -1,
      diaDaSemana: 5,
      fim: { tipo: "nunca" },
    };
    expect(datasDaSerie("2026-12-01", ultimaSexta, { ate: "2027-02-28" })).toEqual([
      "2026-12-25",
      "2027-01-29",
      "2027-02-26",
    ]);
    const bimestral: RegraDeRecorrencia = { frequencia: "mensalDia", intervalo: 2, diaDoMes: 15, fim: { tipo: "nunca" } };
    expect(datasDaSerie("2026-11-15", bimestral, { ate: "2027-05-31" })).toEqual([
      "2026-11-15",
      "2027-01-15",
      "2027-03-15",
      "2027-05-15",
    ]);
  });

  it("a cada 3 semanas (seg e sex) com fim em data: semanas contadas de segunda", () => {
    const regra: RegraDeRecorrencia = {
      frequencia: "semanal",
      intervalo: 3,
      diasDaSemana: [5, 1],
      fim: { tipo: "ate", data: "2027-01-15" },
    };
    // 2026-12-02 é quarta: a segunda dessa semana (30/11) já passou e não entra.
    expect(datasDaSerie("2026-12-02", regra, { ate: "2027-12-31" })).toEqual([
      "2026-12-04",
      "2026-12-21",
      "2026-12-25",
      "2027-01-11",
      "2027-01-15",
    ]);
  });

  it("regrasIguais não depende da ordem das chaves nem da ordem dos dias", () => {
    const a: RegraDeRecorrencia = { frequencia: "semanal", intervalo: 1, diasDaSemana: [5, 1], fim: { tipo: "vezes", vezes: 3 } };
    const b = { fim: { vezes: 3, tipo: "vezes" }, diasDaSemana: [1, 5, 1], intervalo: 1, frequencia: "semanal" } as RegraDeRecorrencia;
    expect(regrasIguais(a, b)).toBe(true);
    expect(regrasIguais(a, { ...a, intervalo: 2 })).toBe(false);
    expect(regrasIguais(null, null)).toBe(true);
    expect(regrasIguais(a, null)).toBe(false);
  });
});

describe("fuso e horário de verão: propriedades", () => {
  // São Paulo teve horário de verão até 2019 (pulo à meia-noite: 00:00 não existia).
  const casos: [string, DataCivil, DataCivil][] = [
    [NY, "2026-03-01", "2026-03-15"],
    [NY, "2026-10-25", "2026-11-08"],
    [SP, "2018-10-28", "2018-11-11"],
    [SP, "2019-02-10", "2019-02-24"],
    [SP, "2026-12-25", "2027-01-05"],
  ];

  it("instante → (dia, hora local) → instante volta ao mesmo, salvo a 2ª passagem da hora repetida", () => {
    for (const [fuso, de, ate] of casos) {
      const inicio = instanteLocal(de, 0, fuso).getTime();
      const fim = instanteLocal(ate, 0, fuso).getTime();
      for (let t = inicio; t < fim; t += 15 * 60_000) {
        const instante = new Date(t);
        const volta = instanteLocal(dataLocal(instante, fuso), minutosLocais(instante, fuso), fuso).getTime();
        expect([t, t - 3_600_000], `${fuso} ${instante.toISOString()}`).toContain(volta);
      }
    }
  });

  it("dia e hora locais → instante: cai no mesmo dia, na mesma hora (ou 1 h depois, no buraco)", () => {
    for (const [fuso, de, ate] of casos) {
      for (let d = de; d <= ate; d = somarDias(d, 1)) {
        for (let m = 0; m < 1440; m += 10) {
          const t = instanteLocal(d, m, fuso);
          expect(dataLocal(t, fuso), `${fuso} ${d} ${m}`).toBe(d);
          expect([m, m + 60], `${fuso} ${d} ${m}`).toContain(minutosLocais(t, fuso));
        }
      }
    }
  });

  it("série diária pela hora de parede: cada ocorrência no seu dia, na hora do item", () => {
    const diaria: RegraDeRecorrencia = { frequencia: "diaria", intervalo: 1, fim: { tipo: "nunca" } };
    for (const [fuso, de, ate] of casos) {
      for (const hora of [0, 30, 60, 90, 120, 150, 180, 480, 1380]) {
        const serie = item({ data: somarDias(de, -5), horaInicio: hora, duracaoMinutos: 45, recorrencia: diaria });
        const os = expandirOcorrencias(serie, [], de, ate, fuso).filter((o) => o.data >= de);
        expect(os).toHaveLength(diasEntre(de, ate) + 1);
        for (const o of os) {
          expect(dataLocal(o.inicio, fuso)).toBe(o.data);
          const local = minutosLocais(o.inicio, fuso);
          expect([hora, hora + 60], `${fuso} ${o.data} ${hora}`).toContain(local);
          const duracao = (o.fim.getTime() - o.inicio.getTime()) / 60_000;
          // Pela hora de parede: 45 min, ou 105 quando o relógio volta durante o evento.
          // No pulo, o evento que começa no buraco mantém a duração (45).
          expect([45, 105], `${fuso} ${o.data} ${hora}`).toContain(duracao);
        }
      }
    }
  });

  it("dia inteiro: termina exatamente onde começa o dia seguinte, mesmo no dia sem 00:00", () => {
    const diaInteiro = item({
      data: "2018-11-01",
      horaInicio: null,
      duracaoMinutos: null,
      recorrencia: { frequencia: "diaria", intervalo: 1, fim: { tipo: "nunca" } },
    });
    const os = expandirOcorrencias(diaInteiro, [], "2018-11-02", "2018-11-06", SP);
    for (let i = 1; i < os.length; i++) expect(os[i]!.inicio).toEqual(os[i - 1]!.fim);
    // 04/11/2018: o relógio de São Paulo pulou de 23:59 para 01:00.
    const dia4 = os.find((o) => o.data === "2018-11-04")!;
    expect(dia4.inicio.toISOString()).toBe("2018-11-04T03:00:00.000Z");
    expect((dia4.fim.getTime() - dia4.inicio.getTime()) / 3_600_000).toBe(23);
  });

  it("'Nª dia-da-semana' e 'última' caem no dia e na semana certos do mês", () => {
    const r = aleatorio(555);
    for (let i = 0; i < 200; i++) {
      const semana = r.escolher([1, 2, 3, 4, 5, -1] as const);
      const dia = r.int(0, 6) as DiaDaSemana;
      const regra: RegraDeRecorrencia = { frequencia: "mensalSemana", intervalo: 1, semanaDoMes: semana, diaDaSemana: dia, fim: { tipo: "nunca" } };
      const inicio = somarDias("2023-01-01", r.int(0, 2500));
      for (const d of datasDaSerie(inicio, regra, { ate: somarDias(inicio, 200) })) {
        expect(diaDaSemana(d)).toBe(dia);
        const { dia: n, ano, mes } = anoMes(d);
        if (semana === -1) expect(n + 7).toBeGreaterThan(diasNoMes(ano, mes));
        else expect(Math.ceil(n / 7)).toBe(semana);
      }
    }
  });
});
