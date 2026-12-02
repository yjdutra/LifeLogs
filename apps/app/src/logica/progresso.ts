import type { Habito, ResumoDoDia } from "@/dados/tipos";

export type { ResumoDoDia } from "@/dados/tipos";

/**
 * Estimativa do resumo do dia (AnelDoDia e as linhas "Manter a ofensiva" e "Bater a meta")
 * para o otimista: o valor oficial é o `summary` de `GET /today` (`Dados.geral.resumo`), e
 * isto só o antecipa depois de um toque, até a resposta chegar. Conta os níveis que cada
 * hábito traz (`ofensiva.mantidaHoje`, `bateuMeta`); hábitos de folga ficam de fora.
 */
export function resumirDia(habitos: readonly Habito[]): ResumoDoDia {
  const ativos = habitos.filter((h) => !h.folgaHoje);
  const metas = ativos.reduce((s, h) => s + h.meta, 0);
  const feitos = ativos.reduce((s, h) => s + Math.min(h.pontosHoje, h.meta), 0);
  return {
    progresso: metas > 0 ? feitos / metas : 0,
    ativos: ativos.length,
    comOfensiva: ativos.filter((h) => h.ofensiva.mantidaHoje).length,
    comMeta: ativos.filter((h) => h.bateuMeta).length,
    todosDeFolga: habitos.length > 0 && ativos.length === 0,
  };
}
