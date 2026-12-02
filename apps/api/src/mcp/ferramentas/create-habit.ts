import { createHabitRequestSchema, habitSchema } from "@lifelogs/shared";
import { z } from "zod";
import { criarHabito } from "../../dominio/habitos/index.js";
import { validarSaida } from "../../lib/saida.js";
import { diasDasSiglas, diasDaSemanaSchema } from "../entradas.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { linhaDoHabito } from "../formato.js";

export const createHabit = definirFerramenta({
  nome: "create_habit",
  titulo: "Criar hábito",
  descricao:
    "Cria um hábito. dailyGoal = meta diária em pontos (padrão 4; fácil 1, média 2, difícil 3 por " +
    "item). activeDays = dias em que o hábito vale (padrão todos); dias fora dele não quebram a " +
    "ofensiva. Marca: criado por IA. Depois: link_habit para itens da agenda ou log_habit avulso.",
  entrada: {
    name: z.string().trim().min(1).max(80),
    dailyGoal: z.number().int().min(1).max(99).optional(),
    activeDays: diasDaSemanaSchema.optional().describe("Siglas, ex.: [\"seg\",\"ter\",\"qua\",\"qui\",\"sex\"]."),
    icon: z.string().trim().min(1).max(40).optional(),
    color: z.string().trim().min(1).max(40).optional(),
  },
  tipo: "escrita",
  async executar(ctx, a) {
    const entrada = createHabitRequestSchema.parse({
      name: a.name,
      dailyGoal: a.dailyGoal,
      activeWeekdays: a.activeDays ? diasDasSiglas(a.activeDays) : undefined,
      icon: a.icon,
      color: a.color,
    });
    const h = validarSaida(habitSchema, await criarHabito(ctx, entrada));
    return {
      id: h.id,
      texto:
        `Hábito criado (criado por IA):\n${linhaDoHabito(h)}\n` +
        `Próximo: link_habit(itemId, habitId=${h.id}, difficulty) ou log_habit(habitId=${h.id}, difficulty).`,
    };
  },
});

export const registrarCreateHabit = registrador(createHabit);
