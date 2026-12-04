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

export const createEvent = definirFerramenta({
  nome: "create_event",
  titulo: "Criar evento",
  descricao:
    "Cria um evento (compromisso com hora, ou de dia inteiro). Evento se registra com check_in " +
    "(fui / não fui); \"fui\" pontua nos hábitos vinculados. Com startTime: durationMinutes (padrão 60). " +
    "Sem startTime: dia inteiro (durationDays, padrão 1). repeat cria uma série; habits vincula " +
    "hábitos com dificuldade (fácil 1, média 2, difícil 3 pontos). reminderMinutesBefore manda push " +
    "no celular do usuário N min antes (só com startTime). Marca: criado por IA. " +
    "Devolve o itemId e a primeira data.",
  entrada: {
    title: z.string().trim().min(1).max(200),
    date: dataSchema.describe("Dia do evento (numa série, a partir de quando repete)."),
    startTime: horaSchema.optional().describe("Início HH:MM. Omita para dia inteiro."),
    durationMinutes: z.number().int().min(1).optional().describe("Duração em minutos (padrão 60)."),
    durationDays: z.number().int().min(1).max(366).optional().describe("Dia inteiro: quantos dias (padrão 1; série: 1)."),
    description: z.string().max(10_000).optional(),
    repeat: repeticaoSchema.optional(),
    habits: vinculosSchema.optional(),
    reminderMinutesBefore: lembreteSchema.optional(),
  },
  tipo: "escrita",
  async executar(ctx, a) {
    const entrada = createItemRequestSchema.parse({
      type: "event",
      title: a.title,
      description: a.description,
      date: a.date,
      startTime: a.startTime ?? null,
      durationMinutes: a.durationMinutes ?? null,
      durationDays: a.durationDays,
      recurrence: a.repeat ? regraDaRepeticao(a.repeat) : null,
      reminderMinutesBefore: a.reminderMinutesBefore ?? null,
      links: a.habits ?? [],
    });
    const item = validarSaida(itemSchema, await criarItem(ctx, entrada));
    return {
      id: item.id,
      texto:
        `Evento criado (criado por IA): ${linhaDoItem(item)}\n` +
        `Próximo: check_in(itemId=${item.id}, date=${item.date}, result=went|missed) no dia; ` +
        "mudar com update_item; hábitos com link_habit.",
    };
  },
});

export const registrarCreateEvent = registrador(createEvent);
