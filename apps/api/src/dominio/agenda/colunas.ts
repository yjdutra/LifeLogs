import type { DataCivil, DiaDaSemana } from "../datas/index.js";
import type { FimDaSerie, RegraDeRecorrencia, SemanaDoMes } from "./tipos.js";

/**
 * A regra como ela fica nas colunas de `itens_de_agenda` (datas já como `AAAA-MM-DD`).
 * A conversão `Date` ⇄ `DataCivil` é da camada de banco; esta é só a forma.
 */
export interface ColunasDaRecorrencia {
  frequencia: "unica" | "diaria" | "semanal" | "mensalDia" | "mensalSemana";
  intervalo: number;
  diasDaSemana: number[];
  diaDoMes: number | null;
  semanaDoMes: number | null;
  diaDaSemanaDoMes: number | null;
  repetirAte: DataCivil | null;
  repetirVezes: number | null;
}

export function colunasDaRegra(regra: RegraDeRecorrencia | null): ColunasDaRecorrencia {
  const vazio: ColunasDaRecorrencia = {
    frequencia: "unica",
    intervalo: 1,
    diasDaSemana: [],
    diaDoMes: null,
    semanaDoMes: null,
    diaDaSemanaDoMes: null,
    repetirAte: null,
    repetirVezes: null,
  };
  if (!regra) return vazio;
  const base = {
    ...vazio,
    frequencia: regra.frequencia,
    intervalo: regra.intervalo,
    repetirAte: regra.fim.tipo === "ate" ? regra.fim.data : null,
    repetirVezes: regra.fim.tipo === "vezes" ? regra.fim.vezes : null,
  };
  switch (regra.frequencia) {
    case "diaria":
      return base;
    case "semanal":
      return { ...base, diasDaSemana: [...new Set(regra.diasDaSemana)].sort((a, b) => a - b) };
    case "mensalDia":
      return { ...base, diaDoMes: regra.diaDoMes };
    case "mensalSemana":
      return { ...base, semanaDoMes: regra.semanaDoMes, diaDaSemanaDoMes: regra.diaDaSemana };
  }
}

/** A volta. Coluna incoerente (ex.: mensal sem dia) lança: é dado corrompido, não pedido. */
export function regraDasColunas(c: ColunasDaRecorrencia): RegraDeRecorrencia | null {
  const fim: FimDaSerie =
    c.repetirAte !== null
      ? { tipo: "ate", data: c.repetirAte }
      : c.repetirVezes !== null
        ? { tipo: "vezes", vezes: c.repetirVezes }
        : { tipo: "nunca" };
  const intervalo = c.intervalo;
  switch (c.frequencia) {
    case "unica":
      return null;
    case "diaria":
      return { frequencia: "diaria", intervalo, fim };
    case "semanal":
      return { frequencia: "semanal", intervalo, diasDaSemana: c.diasDaSemana as DiaDaSemana[], fim };
    case "mensalDia":
      if (c.diaDoMes === null) throw new Error("Série mensal por dia sem dia_do_mes.");
      return { frequencia: "mensalDia", intervalo, diaDoMes: c.diaDoMes, fim };
    case "mensalSemana":
      if (c.semanaDoMes === null || c.diaDaSemanaDoMes === null) {
        throw new Error("Série mensal por semana sem semana_do_mes ou dia_da_semana_do_mes.");
      }
      return {
        frequencia: "mensalSemana",
        intervalo,
        semanaDoMes: c.semanaDoMes as SemanaDoMes,
        diaDaSemana: c.diaDaSemanaDoMes as DiaDaSemana,
        fim,
      };
  }
}
