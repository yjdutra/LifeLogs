import type { EstadoDoDia } from "@/dados/tipos";
import { LETRAS_SEMANA } from "@/lib/datas";

/** Estados visuais da BolinhasSemana (interface.md §4). */
export type EstadoBolinha = "meta" | "mantida" | "nada" | "folga" | "hojePendente" | "futuro";

export interface Bolinha {
  letra: string;
  estado: EstadoBolinha;
}

/** Estado do domínio → estado visual da bolinha. "Antes do início" é neutro, como futuro. */
export function estadoDaBolinha(estado: EstadoDoDia): EstadoBolinha {
  switch (estado) {
    case "metaBatida":
      return "meta";
    case "ofensivaMantida":
      return "mantida";
    case "nada":
      return "nada";
    case "inativo":
      return "folga";
    case "pendente":
      return "hojePendente";
    case "antesDoInicio":
    case "futuro":
      return "futuro";
  }
}

/** Sete bolinhas, de segunda a domingo. Faltando estado, o dia é tratado como futuro. */
export function bolinhasDaSemana(estados: readonly EstadoDoDia[]): Bolinha[] {
  return LETRAS_SEMANA.map((letra, i) => ({
    letra,
    estado: estadoDaBolinha(estados[i] ?? "futuro"),
  }));
}
