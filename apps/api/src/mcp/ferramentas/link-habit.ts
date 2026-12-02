import { itemSchema } from "@lifelogs/shared";
import { vincularHabito } from "../../dominio/agenda/index.js";
import { validarSaida } from "../../lib/saida.js";
import { dificuldadeSchema, habitIdSchema, itemIdSchema } from "../entradas.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { linhaDoItem } from "../formato.js";

export const linkHabit = definirFerramenta({
  nome: "link_habit",
  titulo: "Vincular hábito a item",
  descricao:
    "Faz o item (a série toda) contar para um hábito, com dificuldade easy (1 pt), medium (2) ou " +
    "hard (3); se já conta, troca a dificuldade. Um item pode contar para vários hábitos. Vale para " +
    "os próximos registros; pontos já ganhos ficam como foram. Hábito arquivado não recebe vínculo novo.",
  entrada: { itemId: itemIdSchema, habitId: habitIdSchema, difficulty: dificuldadeSchema },
  tipo: "escrita",
  idempotente: true,
  async executar(ctx, a) {
    const item = validarSaida(itemSchema, await vincularHabito(ctx, a.itemId, a.habitId, a.difficulty));
    return { id: item.id, texto: `Vinculado: ${linhaDoItem(item)}` };
  },
});

export const registrarLinkHabit = registrador(linkHabit);
