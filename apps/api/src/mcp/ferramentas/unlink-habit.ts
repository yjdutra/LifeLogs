import { itemSchema } from "@lifelogs/shared";
import { desvincularHabito } from "../../dominio/agenda/index.js";
import { validarSaida } from "../../lib/saida.js";
import { habitIdSchema, itemIdSchema } from "../entradas.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { linhaDoItem } from "../formato.js";

export const unlinkHabit = definirFerramenta({
  nome: "unlink_habit",
  titulo: "Desvincular hábito de item",
  descricao: "O item (a série toda) deixa de contar para o hábito. Pontos já ganhos ficam no histórico.",
  entrada: { itemId: itemIdSchema, habitId: habitIdSchema },
  tipo: "escrita",
  async executar(ctx, a) {
    const item = validarSaida(itemSchema, await desvincularHabito(ctx, a.itemId, a.habitId));
    return { id: item.id, texto: `Desvinculado: ${linhaDoItem(item)}` };
  },
});

export const registrarUnlinkHabit = registrador(unlinkHabit);
