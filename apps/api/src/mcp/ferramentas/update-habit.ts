import { habitSchema, updateHabitRequestSchema } from "@lifelogs/shared";
import { z } from "zod";
import { arquivarHabito, editarHabito } from "../../dominio/habitos/index.js";
import { validarSaida } from "../../lib/saida.js";
import { diasDasSiglas, diasDaSemanaSchema, habitIdSchema } from "../entradas.js";
import { definirFerramenta, Recusa, registrador } from "../ferramenta.js";
import { linhaDoHabito } from "../formato.js";

export const updateHabit = definirFerramenta({
  nome: "update_habit",
  titulo: "Alterar hábito",
  descricao:
    "Altera nome, meta diária, dias ativos, ícone ou cor, e arquiva (archived=true) ou desarquiva " +
    "(false). Meta e dias ativos valem de hoje em diante (o passado usa a configuração da época). " +
    "Arquivar tira o hábito do dia a dia sem apagar o histórico; arquivado não recebe vínculos nem " +
    "registros novos. Não há exclusão de hábito.",
  entrada: {
    habitId: habitIdSchema,
    name: z.string().trim().min(1).max(80).optional(),
    dailyGoal: z.number().int().min(1).max(99).optional(),
    activeDays: diasDaSemanaSchema.optional(),
    icon: z.string().trim().min(1).max(40).nullable().optional(),
    color: z.string().trim().min(1).max(40).nullable().optional(),
    archived: z.boolean().optional().describe("true = arquivar · false = desarquivar."),
  },
  tipo: "escrita",
  async executar(ctx, a) {
    const { habitId, archived, activeDays, ...resto } = a;
    const campos = {
      ...Object.fromEntries(Object.entries(resto).filter(([, v]) => v !== undefined)),
      ...(activeDays ? { activeWeekdays: diasDasSiglas(activeDays) } : {}),
    };
    if (Object.keys(campos).length === 0 && archived === undefined) {
      throw new Recusa("nada para mudar: envie ao menos um campo.");
    }
    let habit = null;
    if (Object.keys(campos).length > 0) {
      habit = await editarHabito(ctx, habitId, updateHabitRequestSchema.parse(campos));
    }
    if (archived !== undefined) habit = await arquivarHabito(ctx, habitId, archived);
    const h = validarSaida(habitSchema, habit);
    return { id: h.id, texto: `Hábito alterado:\n${linhaDoHabito(h)}` };
  },
});

export const registrarUpdateHabit = registrador(updateHabit);
