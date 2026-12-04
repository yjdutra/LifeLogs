import { z } from "zod";
import {
  dateSchema,
  difficultySchema,
  idSchema,
  instantSchema,
  monthSchema,
  timeSchema,
  weekdaySchema,
} from "./comum.js";
import { currentStreakSchema, habitSchema } from "./habitos.js";

/**
 * Agenda: itens (evento | atividade), séries e ocorrências. Uma ocorrência é
 * identificada por `itemId` + `originalDate` (a data que a regra dá; nunca muda,
 * mesmo se a ocorrência for movida). Datas no fuso da conta.
 */

export const itemTypeSchema = z.enum(["event", "activity"]);

export const recurrenceEndSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("never") }),
  z.object({ type: z.literal("until"), date: dateSchema }),
  /** Conta as datas da regra, inclusive as que forem canceladas depois. */
  z.object({ type: z.literal("count"), count: z.number().int().min(1).max(9999) }),
]);

const intervalSchema = z.number().int().min(1).max(999).default(1);
const endSchema = recurrenceEndSchema.default({ type: "never" });

/**
 * Regra da série, como no Google Agenda. "Dias úteis" = weekly com [1..5].
 * Mensal: "todo dia N" (`monthlyDay`; meses sem o dia são pulados) ou "Nª quarta"
 * (`monthlyWeek`, `weekOfMonth` 1..5 ou -1 = última).
 */
export const recurrenceSchema = z.discriminatedUnion("frequency", [
  z.object({ frequency: z.literal("daily"), interval: intervalSchema, end: endSchema }),
  z.object({
    frequency: z.literal("weekly"),
    interval: intervalSchema,
    weekdays: z.array(weekdaySchema).min(1).max(7),
    end: endSchema,
  }),
  z.object({
    frequency: z.literal("monthlyDay"),
    interval: intervalSchema,
    monthDay: z.number().int().min(1).max(31),
    end: endSchema,
  }),
  z.object({
    frequency: z.literal("monthlyWeek"),
    interval: intervalSchema,
    weekOfMonth: z.union([
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
      z.literal(5),
      z.literal(-1),
    ]),
    weekday: weekdaySchema,
    end: endSchema,
  }),
]);

/** Um hábito para o qual o item conta (vários por item, cada um com a sua dificuldade). */
export const itemLinkSchema = z.object({
  habitId: idSchema,
  habitName: z.string(),
  icon: z.string().nullable(),
  color: z.string().nullable(),
  difficulty: difficultySchema,
  points: z.number().int(),
  habitArchived: z.boolean(),
});

export const linkInputSchema = z.object({ habitId: idSchema, difficulty: difficultySchema });

/** Lembrete máximo: um dia antes. */
export const MAX_REMINDER_MINUTES = 1440;

/**
 * Lembrete por push N minutos antes do início (0 = na hora, até 1440). Só item com
 * hora: sem `startTime`, o servidor recusa (422 `RULE_VIOLATION`).
 */
export const reminderMinutesSchema = z.number().int().min(0).max(MAX_REMINDER_MINUTES);

/** O item (a série inteira, se for série). `date` = a primeira ocorrência. */
export const itemSchema = z.object({
  id: idSchema,
  type: itemTypeSchema,
  title: z.string(),
  description: z.string(),
  date: dateSchema,
  /** Nulo: evento de dia inteiro / atividade sem hora. */
  startTime: timeSchema.nullable(),
  /** Só evento com hora. */
  durationMinutes: z.number().int().nullable(),
  /** Só evento de dia inteiro (série: sempre 1). */
  durationDays: z.number().int(),
  recurrence: recurrenceSchema.nullable(),
  /** Lembrete da série (minutos antes do início); nulo = sem lembrete. */
  reminderMinutesBefore: z.number().int().nullable(),
  links: z.array(itemLinkSchema),
  cardId: idSchema.nullable(),
  createdByAi: z.boolean(),
  createdAt: instantSchema,
  updatedAt: instantSchema,
});

/**
 * `POST /items`. Atividade: `startTime` opcional, sem duração. Evento: `startTime` +
 * `durationMinutes` (padrão 60), ou sem `startTime` = dia inteiro (`durationDays`).
 * Numa série, `date` vira a primeira data que a regra gera a partir dela.
 */
export const createItemRequestSchema = z.object({
  type: itemTypeSchema,
  title: z.string().trim().min(1).max(200),
  description: z.string().max(10_000).default(""),
  date: dateSchema,
  startTime: timeSchema.nullable().default(null),
  durationMinutes: z.number().int().min(1).nullable().default(null),
  durationDays: z.number().int().min(1).max(366).default(1),
  recurrence: recurrenceSchema.nullable().default(null),
  /** Nulo (padrão) = sem lembrete. Exige `startTime`. */
  reminderMinutesBefore: reminderMinutesSchema.nullable().default(null),
  links: z.array(linkInputSchema).max(20).default([]),
  cardId: idSchema.nullable().default(null),
});

/** `this` = só esta · `following` = esta e as seguintes · `all` = todas. */
export const scopeSchema = z.enum(["this", "following", "all"]);

/**
 * `PATCH /items/:id`. Só os campos enviados mudam. Numa série, `scope` e
 * `occurrenceDate` (a `originalDate` da ocorrência tocada) são obrigatórios na prática;
 * item único ignora os dois. `date` é a nova data DA OCORRÊNCIA escolhida (desloca a
 * regra em `following`/`all`). Horário, dias e regra mudam só de hoje em diante; o
 * passado fica. Hábitos do item: `PUT/DELETE /items/:id/links/:habitId`.
 */
export const updateItemRequestSchema = z.object({
  scope: scopeSchema.default("this"),
  occurrenceDate: dateSchema.optional(),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(10_000).optional(),
  date: dateSchema.optional(),
  startTime: timeSchema.nullable().optional(),
  durationMinutes: z.number().int().min(1).nullable().optional(),
  durationDays: z.number().int().min(1).max(366).optional(),
  /** `null` = deixa de repetir. Não vale em `this`. */
  recurrence: recurrenceSchema.nullable().optional(),
  /**
   * `null` = sem lembrete. Segue o escopo como título e descrição: `this` vale só para a
   * ocorrência, `following` a partir dela, `all` para a série. Exige hora (a do item, ou
   * a da ocorrência em `this`): tirar a hora de item com lembrete pede `null` junto.
   */
  reminderMinutesBefore: reminderMinutesSchema.nullable().optional(),
});

/** Exceção (ocorrência movida ou com texto próprio) que não acompanhou a edição: avisar. */
export const discardedExceptionSchema = z.object({
  originalDate: dateSchema,
  movedTo: z
    .object({
      date: dateSchema,
      startTime: timeSchema.nullable(),
      durationMinutes: z.number().int().nullable(),
    })
    .nullable(),
  title: z.string().nullable(),
  description: z.string().nullable(),
  /** Presente quando a ocorrência tinha lembrete próprio (nulo = estava sem lembrete). */
  reminderMinutesBefore: z.number().int().nullable().optional(),
});

export const updateItemResponseSchema = z.object({
  /** Falso quando o pedido não mudava nada. */
  changed: z.boolean(),
  /** O item editado (mesmo id); nulo se ele ficou vazio e foi apagado na divisão. */
  item: itemSchema.nullable(),
  /** Séries criadas pela divisão (intermediária e/ou nova), na ordem do tempo. */
  createdItems: z.array(itemSchema),
  deletedItemIds: z.array(idSchema),
  discardedExceptions: z.array(discardedExceptionSchema),
});

/** `DELETE /items/:id?scope=this|following|all&occurrenceDate=AAAA-MM-DD`. */
export const deleteItemQuerySchema = z.object({
  scope: scopeSchema.default("this"),
  occurrenceDate: dateSchema.optional(),
});

export const deleteItemResponseSchema = z.object({
  itemId: idSchema,
  /** O item inteiro saiu (senão, só a ocorrência ou o fim da série). */
  itemDeleted: z.boolean(),
});

/** `POST /items/:id/convert`: vale para a série toda. */
export const convertItemRequestSchema = z.object({
  to: itemTypeSchema,
  /** Para evento com hora (padrão 60). */
  durationMinutes: z.number().int().min(1).max(1440).optional(),
});

export const itemResponseSchema = z.object({ item: itemSchema });

/** `PUT /items/:id/links/:habitId`. */
export const linkUpsertRequestSchema = z.object({ difficulty: difficultySchema });
export const linkParamsSchema = z.object({ id: idSchema, habitId: idSchema });

/* ---------------------------------------------------------------- ocorrências */

/**
 * - `pending`: ainda não acabou (hoje ou futuro) e sem registro;
 * - `done`: atividade concluída; `went`: evento "fui";
 * - `missed`: atividade passada não concluída ("faltou") OU evento "não fui";
 * - `noRecord`: evento passado sem check-in.
 * `recorded` diz se há registro gravado (desfazível).
 */
export const occurrenceStatusSchema = z.enum(["pending", "done", "missed", "went", "noRecord"]);

export const occurrenceSchema = z.object({
  /** `itemId:originalDate`. */
  key: z.string(),
  itemId: idSchema,
  originalDate: dateSchema,
  /** Onde ela cai (≠ `originalDate` se foi movida). */
  date: dateSchema,
  /** Último dia local que ela toca (evento que passa da meia-noite / vários dias). */
  lastDay: dateSchema,
  type: itemTypeSchema,
  title: z.string(),
  description: z.string(),
  startTime: timeSchema.nullable(),
  endTime: timeSchema.nullable(),
  durationMinutes: z.number().int().nullable(),
  durationDays: z.number().int(),
  allDay: z.boolean(),
  startsAt: instantSchema,
  endsAt: instantSchema,
  status: occurrenceStatusSchema,
  recorded: z.boolean(),
  recordedAt: instantSchema.nullable(),
  recordedByAi: z.boolean(),
  links: z.array(itemLinkSchema),
  recurring: z.boolean(),
  recurrence: recurrenceSchema.nullable(),
  /**
   * Lembrete DESTA ocorrência (o próprio, em `this`, ou o da série); nulo = sem lembrete
   * ou ocorrência sem hora.
   */
  reminderMinutesBefore: z.number().int().nullable(),
  moved: z.boolean(),
  createdByAi: z.boolean(),
  cardId: idSchema.nullable(),
});

export const occurrenceParamsSchema = z.object({ id: idSchema, date: dateSchema });

/**
 * `PUT /items/:id/occurrences/:date/record` (`:date` = `originalDate`). Atividade
 * aceita `done`; evento, `went` ou `missed` (não fui). Dia futuro é recusado. Hoje e
 * ontem contam para ofensiva; antes disso, só corrigem o histórico.
 */
export const recordRequestSchema = z.object({ status: z.enum(["done", "went", "missed"]) });

/** Resposta do registro e do desfazer: a ocorrência e os hábitos dela atualizados. */
export const recordResponseSchema = z.object({
  occurrence: occurrenceSchema,
  habits: z.array(habitSchema),
});

/* ---------------------------------------------------------------- leitura */

/** `GET /today`. */
export const todayResponseSchema = z.object({
  date: dateSchema,
  timezone: z.string(),
  now: instantSchema,
  /** Ocorrências que tocam hoje, em ordem (dia inteiro primeiro, depois por hora). */
  items: z.array(occurrenceSchema),
  /** Hábitos não arquivados (faixa de HabitoMini), mesma ordem de `GET /habits`. */
  habits: z.array(habitSchema),
  summary: z.object({
    /** % do dia: Σ min(pontos, meta) / Σ metas dos hábitos ativos hoje (0 sem nenhum). */
    progress: z.number().min(0).max(1),
    /** Hábitos ativos hoje (não arquivados e em dia ativo). */
    activeHabits: z.number().int(),
    /** "Manter a ofensiva · x de y hábitos". */
    habitsKept: z.number().int(),
    /** "Bater a meta · x de y hábitos". */
    habitsMetGoal: z.number().int(),
    /** Há hábitos e todos estão de folga hoje. */
    restDay: z.boolean(),
    /** Ofensiva geral. */
    streak: currentStreakSchema,
    metGoalToday: z.boolean(),
    /** Card "Fechar ontem". */
    yesterday: z.object({
      date: dateSchema,
      pendingCheckIns: z.number().int(),
      missed: z.number().int(),
    }),
  }),
});

/** `GET /agenda/day?date=`. */
export const dayQuerySchema = z.object({ date: dateSchema });

export const dayResponseSchema = z.object({
  date: dateSchema,
  today: dateSchema,
  items: z.array(occurrenceSchema),
  total: z.number().int(),
  /** Com registro (concluída, fui, não fui). */
  resolved: z.number().int(),
});

/** `GET /agenda/month?month=AAAA-MM` (padrão: o mês de hoje). */
export const agendaMonthQuerySchema = z.object({ month: monthSchema.optional() });

/**
 * Marcador do CalendarioMes. Dia passado: o pior status (`missed` > `noRecord` >
 * `done`). Hoje e futuro: `hasItems`. Sem itens: `none`.
 */
export const monthMarkerSchema = z.enum(["none", "hasItems", "done", "noRecord", "missed"]);

export const agendaMonthResponseSchema = z.object({
  month: monthSchema,
  today: dateSchema,
  days: z.array(z.object({ date: dateSchema, marker: monthMarkerSchema, count: z.number().int() })),
});

/** Período da agenda (`agendaDoPeriodo`, usado pelo MCP `list_agenda`): no máximo 62 dias. */
export const MAX_DIAS_DO_PERIODO_DA_AGENDA = 62;

export const agendaRangeQuerySchema = z.object({ from: dateSchema, to: dateSchema });

export const agendaRangeResponseSchema = z.object({
  from: dateSchema,
  to: dateSchema,
  today: dateSchema,
  timezone: z.string(),
  /** Todos os dias do período, em ordem; cada um com as ocorrências que o tocam. */
  days: z.array(z.object({ date: dateSchema, items: z.array(occurrenceSchema) })),
});

export type ItemType = z.infer<typeof itemTypeSchema>;
export type Recurrence = z.infer<typeof recurrenceSchema>;
export type ItemLink = z.infer<typeof itemLinkSchema>;
export type Item = z.infer<typeof itemSchema>;
export type CreateItemRequest = z.infer<typeof createItemRequestSchema>;
export type Scope = z.infer<typeof scopeSchema>;
export type UpdateItemRequest = z.infer<typeof updateItemRequestSchema>;
export type DiscardedException = z.infer<typeof discardedExceptionSchema>;
export type UpdateItemResponse = z.infer<typeof updateItemResponseSchema>;
export type DeleteItemQuery = z.infer<typeof deleteItemQuerySchema>;
export type DeleteItemResponse = z.infer<typeof deleteItemResponseSchema>;
export type ConvertItemRequest = z.infer<typeof convertItemRequestSchema>;
export type OccurrenceStatus = z.infer<typeof occurrenceStatusSchema>;
export type Occurrence = z.infer<typeof occurrenceSchema>;
export type RecordRequest = z.infer<typeof recordRequestSchema>;
export type RecordResponse = z.infer<typeof recordResponseSchema>;
export type TodayResponse = z.infer<typeof todayResponseSchema>;
export type DayResponse = z.infer<typeof dayResponseSchema>;
export type MonthMarker = z.infer<typeof monthMarkerSchema>;
export type AgendaMonthResponse = z.infer<typeof agendaMonthResponseSchema>;
export type AgendaRangeQuery = z.infer<typeof agendaRangeQuerySchema>;
export type AgendaRangeResponse = z.infer<typeof agendaRangeResponseSchema>;
