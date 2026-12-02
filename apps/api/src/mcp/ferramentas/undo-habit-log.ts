import { entrySchema, habitSchema } from "@lifelogs/shared";
import { z } from "zod";
import { desfazerAvulsoPorId } from "../../dominio/habitos/index.js";
import { validarSaida } from "../../lib/saida.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { dia, linhaDoHabito, pts } from "../formato.js";

const respostaSchema = z.object({ entry: entrySchema, habit: habitSchema });

export const undoHabitLog = definirFerramenta({
  nome: "undo_habit_log",
  titulo: "Desfazer registro avulso",
  descricao:
    "Desfaz um registro avulso (log_habit) pelo entryId e tira os pontos. Num dia congelado (antes de " +
    "ontem) só corrige o histórico. Pontos de item da agenda se desfazem com undo_record.",
  entrada: { entryId: z.string().uuid().describe("entryId devolvido por log_habit.") },
  tipo: "escrita",
  async executar(ctx, a) {
    const { entry, habit } = validarSaida(respostaSchema, await desfazerAvulsoPorId(ctx, a.entryId));
    return {
      id: habit.id,
      texto: `Desfeito: −${pts(entry.points)} em ${habit.name} (${dia(entry.date)}).\n${linhaDoHabito(habit)}`,
    };
  },
});

export const registrarUndoHabitLog = registrador(undoHabitLog);
