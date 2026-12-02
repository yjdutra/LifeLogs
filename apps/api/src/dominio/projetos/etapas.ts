/** Projeto novo nasce com estas etapas, editáveis depois (PROPOSTA §4.1). */
export const ETAPAS_INICIAIS = ["A fazer", "Fazendo", "Feito"] as const;

export function etapasIniciais(): { nome: string; ordem: number }[] {
  return ETAPAS_INICIAIS.map((nome, ordem) => ({ nome, ordem }));
}
