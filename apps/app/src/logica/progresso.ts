import type { Habito } from "@/dados/tipos";

/**
 * Resumo do dia para o cabeçalho do Hoje (AnelDoDia e as duas linhas "Manter a ofensiva"
 * e "Bater a meta"). Só conta e soma o que o domínio já calculou por hábito (os níveis vêm
 * de `ofensiva.mantidaHoje` e `bateuMeta`, não dos pontos); hábitos de
 * folga ficam de fora. Pendente: a API devolver `progressoDoDia` pronto, e isto sai daqui.
 */
export interface ResumoDoDia {
  /** 0 a 1: pontos até a meta somados sobre as metas somadas. */
  progresso: number;
  ativos: number;
  comOfensiva: number;
  comMeta: number;
  todosDeFolga: boolean;
}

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
