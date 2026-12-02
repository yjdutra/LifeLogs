import type { DataCivil } from "@/dados/tipos";
import { diaDoMes, gradeDoMes, mesDe } from "@/lib/datas";

/**
 * Montagem visual do CalendarioMes da Agenda (§3.3). O marcador de cada data chega pronto
 * (o pior status do dia é conta do domínio); aqui só se decide o que desenhar.
 */

/** Marcador por data, como vem dos dados. Data ausente = sem itens. */
export type MarcadorDoDia = "feito" | "semRegistro" | "faltou" | "temItens";

/** O ponto sob o número: cor do status no passado; neutro em hoje e no futuro. */
export type PontoDoDia = "feito" | "semRegistro" | "faltou" | "neutro" | null;

export interface CelulaMes {
  data: DataCivil;
  numero: number;
  /** Falso para os dias dos meses vizinhos que completam a semana. */
  doMes: boolean;
  ehHoje: boolean;
  selecionado: boolean;
  ponto: PontoDoDia;
}

export function pontoDoDia(
  data: DataCivil,
  hoje: DataCivil,
  marcador: MarcadorDoDia | undefined,
): PontoDoDia {
  if (!marcador) return null;
  if (data >= hoje || marcador === "temItens") return "neutro";
  return marcador;
}

export function montarCalendarioMes(
  mes: string,
  selecionado: DataCivil,
  hoje: DataCivil,
  marcadores: Readonly<Record<DataCivil, MarcadorDoDia>> = {},
): CelulaMes[][] {
  return gradeDoMes(mes).map((semana) =>
    semana.map((data) => ({
      data,
      numero: diaDoMes(data),
      doMes: mesDe(data) === mes,
      ehHoje: data === hoje,
      selecionado: data === selecionado,
      ponto: pontoDoDia(data, hoje, marcadores[data]),
    })),
  );
}
