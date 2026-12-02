import type { RegraDeRecorrencia } from "../../src/dominio/agenda/index.js";
import type { DataCivil, DiaDaSemana } from "../../src/dominio/datas/index.js";
import { somarDias } from "../../src/dominio/datas/index.js";

/**
 * Gerador pseudoaleatório com semente (mulberry32): o laço falha sempre igual.
 * `QA_SEMENTE=n` troca todas as sementes de uma vez (rodar as propriedades com outras
 * sementes, sem editar os testes); sem ela, vale a semente do teste.
 */
export function aleatorio(semente: number) {
  let a = (semente ^ Number(process.env.QA_SEMENTE ?? 0)) >>> 0;
  const proximo = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(proximo() * (max - min + 1));
  const escolher = <T>(lista: readonly T[]): T => lista[int(0, lista.length - 1)]!;
  return { proximo, int, escolher };
}

export type Aleatorio = ReturnType<typeof aleatorio>;

/** Dias que forçam bordas: bissexto, virada de ano, fim de mês, viradas de horário. */
const INICIOS_DE_BORDA: DataCivil[] = [
  "2024-02-29",
  "2027-12-31",
  "2028-01-31",
  "2026-03-08",
  "2026-11-01",
  "2026-12-28",
  "2018-11-04",
];

/** Uma série sorteada: todos os tipos, intervalos 1–4 (às vezes 12) e os três fins. */
export function regraAleatoria(r: Aleatorio): { inicio: DataCivil; regra: RegraDeRecorrencia } {
  const inicio = r.proximo() < 0.2 ? r.escolher(INICIOS_DE_BORDA) : somarDias("2023-01-01", r.int(0, 2900));
  const intervalo = r.proximo() < 0.1 ? 12 : r.int(1, 4);
  const sorteio = r.proximo();
  const fim: RegraDeRecorrencia["fim"] =
    sorteio < 0.4
      ? { tipo: "nunca" }
      : sorteio < 0.7
        ? { tipo: "ate", data: somarDias(inicio, r.int(0, 700)) }
        : { tipo: "vezes", vezes: r.int(1, 40) };
  const dia = () => r.int(0, 6) as DiaDaSemana;
  switch (r.int(0, 3)) {
    case 0:
      return { inicio, regra: { frequencia: "diaria", intervalo, fim } };
    case 1: {
      const dias = [...new Set(Array.from({ length: r.int(1, 4) }, dia))];
      return { inicio, regra: { frequencia: "semanal", intervalo, diasDaSemana: dias, fim } };
    }
    case 2:
      return {
        inicio,
        regra: { frequencia: "mensalDia", intervalo, diaDoMes: r.proximo() < 0.3 ? r.int(28, 31) : r.int(1, 31), fim },
      };
    default:
      return {
        inicio,
        regra: {
          frequencia: "mensalSemana",
          intervalo,
          semanaDoMes: r.escolher([1, 2, 3, 4, 5, -1] as const),
          diaDaSemana: dia(),
          fim,
        },
      };
  }
}
