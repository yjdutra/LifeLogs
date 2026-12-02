import type { DataCivil, DiaDoHistorico, EstadoDoDia, PendenciasDeOntem, StatusDoItem } from "@/dados/tipos";

/**
 * Uma regra só para Hoje e Agenda: o item está resolvido quando o usuário deu o
 * resultado (concluída, fui ou não fui). "Não fui" não pontua, mas sai da lista de
 * pendentes; por isso o rótulo é "resolvidos", não "feitos". Cancelado não é resolvido
 * nem pendente: não conta e não impede o "Tudo feito".
 */
export const estaResolvido = (s: StatusDoItem): boolean => s === "concluida" || s === "fui" || s === "naoFui";

export const estaPendente = (s: StatusDoItem): boolean => !estaResolvido(s) && s !== "cancelado";

/** "1 check-in pendente · 2 faltaram"; null se não há nada a fechar (0/0). */
export function textoDeOntem(p: PendenciasDeOntem | null): string | null {
  if (!p) return null;
  const partes: string[] = [];
  const c = p.checkInsPendentes;
  const f = p.faltaram;
  if (c > 0) partes.push(c === 1 ? "1 check-in pendente" : `${c} check-ins pendentes`);
  if (f > 0) partes.push(f === 1 ? "1 faltou" : `${f} faltaram`);
  return partes.length ? `Ontem: ${partes.join(" · ")}` : null;
}

/** O estado de um dia no histórico (para a folha Dia); sem registro, "nada". */
export function estadoNoHistorico(dias: readonly DiaDoHistorico[], data: DataCivil): EstadoDoDia {
  return dias.find((d) => d.data === data)?.estado ?? "nada";
}
