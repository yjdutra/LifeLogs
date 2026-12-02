import type { Item } from "@/dados/tipos";

/**
 * A atividade de hoje, vinculada ao hábito e ainda pendente, que a AcaoRapidaHabito
 * conclui: a de horário mais cedo; as sem horário vêm depois, na ordem da lista.
 * Eventos ficam de fora (pedem Fui/Não fui, não "Concluir").
 */
export function proximoItemPendente(habitoId: string, itens: readonly Item[]): Item | undefined {
  return itens
    .filter((i) => i.tipo === "atividade" && i.status === "pendente" && i.vinculos.some((v) => v.habitoId === habitoId))
    .reduce<Item | undefined>((melhor, i) => {
      if (!melhor) return i;
      const a = melhor.inicio ?? Number.POSITIVE_INFINITY;
      const b = i.inicio ?? Number.POSITIVE_INFINITY;
      return b < a ? i : melhor;
    }, undefined);
}
