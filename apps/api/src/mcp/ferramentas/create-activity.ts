import { createItemRequestSchema, itemSchema } from "@lifelogs/shared";
import { z } from "zod";
import { criarItem } from "../../dominio/agenda/index.js";
import { validarSaida } from "../../lib/saida.js";
import {
  dataSchema,
  horaSchema,
  lembreteSchema,
  regraDaRepeticao,
  repeticaoSchema,
  vinculosSchema,
} from "../entradas.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { linhaDoItem } from "../formato.js";

export const createActivity = definirFerramenta({
  nome: "create_activity",
  titulo: "Criar atividade",
  descricao:
    "Cria uma atividade (algo a fazer no dia, hora opcional, sem duração). Atividade se registra com " +
    "complete_activity e pontua nos hábitos vinculados; passado o dia sem conclusão, fica \"faltou\". " +
    "repeat cria uma série (diária, dias da semana, a cada N semanas, mensal...); habits vincula " +
    "hábitos com dificuldade (fácil 1, média 2, difícil 3 pontos). reminderMinutesBefore manda push " +
    "no celular do usuário N min antes (só com startTime). Marca: criado por IA. " +
    "Devolve o itemId e a primeira data.",
  entrada: {
    title: z.string().trim().min(1).max(200),
    date: dataSchema.describe("Dia da atividade (numa série, a partir de quando repete)."),
    startTime: horaSchema.optional().describe("Hora HH:MM, opcional."),
    description: z.string().max(10_000).optional(),
    repeat: repeticaoSchema.optional(),
    habits: vinculosSchema.optional(),
    reminderMinutesBefore: lembreteSchema.optional(),
  },
  tipo: "escrita",
  async executar(ctx, a) {
    const entrada = createItemRequestSchema.parse({
      type: "activity",
      title: a.title,
      description: a.description,
      date: a.date,
      startTime: a.startTime ?? null,
      recurrence: a.repeat ? regraDaRepeticao(a.repeat) : null,
      reminderMinutesBefore: a.reminderMinutesBefore ?? null,
      links: a.habits ?? [],
    });
    const item = validarSaida(itemSchema, await criarItem(ctx, entrada));
    return {
      id: item.id,
      texto:
        `Atividade criada (criado por IA): ${linhaDoItem(item)}\n` +
        `Próximo: complete_activity(itemId=${item.id}, date=${item.date}) quando fizer; ` +
        "mudar com update_item; hábitos com link_habit.",
    };
  },
});

export const registrarCreateActivity = registrador(createActivity);
