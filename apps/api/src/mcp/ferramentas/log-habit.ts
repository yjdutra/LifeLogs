import { createEntryRequestSchema, entryResponseSchema } from "@lifelogs/shared";
import { z } from "zod";
import { registrarAvulso } from "../../dominio/habitos/index.js";
import { validarSaida } from "../../lib/saida.js";
import { dataSchema, dificuldadeSchema, habitIdSchema } from "../entradas.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { dia, linhaDoHabito, pts } from "../formato.js";

export const logHabit = definirFerramenta({
  nome: "log_habit",
  titulo: "Registro avulso de hábito",
  descricao:
    "Registra algo feito fora da agenda (\"corri 30 min\") num hábito: easy 1 pt, medium 2, hard 3. " +
    "date padrão hoje; nunca futuro. Hoje e ontem contam para a ofensiva; antes disso só o histórico. " +
    "Hábito arquivado não recebe registro. Marca: criado por IA. Desfazer: undo_habit_log(entryId).",
  entrada: {
    habitId: habitIdSchema,
    difficulty: dificuldadeSchema,
    date: dataSchema.optional().describe("Padrão hoje."),
    description: z.string().trim().max(200).optional(),
  },
  tipo: "escrita",
  async executar(ctx, a) {
    const entrada = createEntryRequestSchema.parse({
      difficulty: a.difficulty,
      date: a.date,
      description: a.description,
    });
    const { entry, habit } = validarSaida(entryResponseSchema, await registrarAvulso(ctx, a.habitId, entrada));
    return {
      id: entry.id,
      texto:
        `Registrado (criado por IA): +${pts(entry.points)} em ${habit.name} · entryId=${entry.id} · ${dia(entry.date)}` +
        (entry.countsForStreak ? "" : " · só histórico (dia congelado: ofensiva e meta daquele dia não mudam)") +
        `\n${linhaDoHabito(habit)}\nDesfazer: undo_habit_log(entryId=${entry.id}).`,
    };
  },
});

export const registrarLogHabit = registrador(logHabit);
