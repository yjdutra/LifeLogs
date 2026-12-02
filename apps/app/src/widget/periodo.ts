import { instanteNoFuso } from "@/lib/relogio";

import type { Periodo } from "./catalogo";

/**
 * Períodos do widget no fuso do usuário (§2.4): madrugada 00:00–04:59, manhã 05:00–11:59,
 * tarde 12:00–17:59 e noite 18:00–23:59. O dia vira à meia-noite, mas a madrugada é calma:
 * a ofensiva em risco não grita "Última chance!" logo depois da virada.
 */

/** Minuto do dia em que cada período começa, em ordem. */
export const VIRADAS: readonly { minuto: number; periodo: Periodo }[] = [
  { minuto: 0, periodo: "madrugada" },
  { minuto: 5 * 60, periodo: "manha" },
  { minuto: 12 * 60, periodo: "tarde" },
  { minuto: 18 * 60, periodo: "noite" },
];

/** O período de um horário (minutos desde 00:00 no fuso do usuário). */
export function periodoDe(minutos: number): Periodo {
  let atual: Periodo = "madrugada";
  for (const v of VIRADAS) if (minutos >= v.minuto) atual = v.periodo;
  return atual;
}

/**
 * O instante da próxima troca de período (05:00, 12:00, 18:00 ou 00:00 no fuso), para o
 * alarme do widget (§2.10). Conta em minutos de parede: numa mudança de horário de verão
 * pode errar por 1 h, e a atualização periódica de 30 min corrige.
 */
export function proximaVirada(agora: Date, fuso: string): Date {
  const { minutos } = instanteNoFuso(agora, fuso);
  const proxima = VIRADAS.find((v) => v.minuto > minutos)?.minuto ?? 24 * 60;
  const inicioDoMinuto = agora.getTime() - (agora.getTime() % 60_000);
  return new Date(inicioDoMinuto + (proxima - minutos) * 60_000);
}
