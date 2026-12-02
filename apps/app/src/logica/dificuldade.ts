import type { NivelDificuldade } from "@/tema/tokens";

/**
 * Espelho de `PONTOS_POR_DIFICULDADE` (apps/api/src/dominio/habitos/pontuacao.ts), só para
 * os rótulos ("Fácil +1") e o registro avulso otimista. Pendente: o back exportar a
 * constante em packages/shared para o app importar dali.
 */
export const PONTOS_DO_NIVEL: Record<NivelDificuldade, number> = { facil: 1, media: 2, dificil: 3 };

export const ROTULO_DO_NIVEL: Record<NivelDificuldade, string> = {
  facil: "Fácil",
  media: "Média",
  dificil: "Difícil",
};

export const NIVEIS: readonly NivelDificuldade[] = ["facil", "media", "dificil"];

/** A maior dificuldade entre os vínculos (os pips do item mostram essa). */
export function maiorDificuldade(niveis: readonly NivelDificuldade[]): NivelDificuldade | null {
  let maior: NivelDificuldade | null = null;
  for (const n of niveis) {
    if (maior === null || PONTOS_DO_NIVEL[n] > PONTOS_DO_NIVEL[maior]) maior = n;
  }
  return maior;
}
