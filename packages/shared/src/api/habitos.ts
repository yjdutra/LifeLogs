import { z } from "zod";
import {
  dateSchema,
  difficultySchema,
  idSchema,
  instantSchema,
  monthSchema,
  weekdaySchema,
} from "./comum.js";

/**
 * Hábitos, pontos e ofensiva. Regras (decisões 2026-12-02): fácil 1 · média 2 · difícil 3;
 * meta diária por hábito; ofensiva = dias seguidos com ≥ 1 registro (dias fora dos dias
 * ativos não quebram); só hoje e ontem mexem na ofensiva; semana de segunda a domingo.
 */

/**
 * Estado de um dia no calendário/semana:
 * - `goalMet`: bateu a meta (mantém a ofensiva também);
 * - `kept`: manteve a ofensiva (≥ 1 registro) sem bater a meta;
 * - `pending`: hoje, dia ativo, ainda sem registro;
 * - `missed`: dia ativo passado sem registro (quebrou a ofensiva);
 * - `rest`: fora dos dias ativos (ou arquivado), sem registro: neutro;
 * - `beforeStart`: antes do hábito existir;
 * - `future`: depois de hoje, dia ativo.
 */
export const dayStateSchema = z.enum([
  "goalMet",
  "kept",
  "pending",
  "missed",
  "rest",
  "beforeStart",
  "future",
]);

export const weekSummarySchema = z.object({
  /** A segunda-feira da semana. */
  weekStart: dateSchema,
  /** Denominador do "3 de 5 dias com meta nesta semana". */
  activeDays: z.number().int(),
  daysWithGoal: z.number().int(),
  /** Segunda a domingo (BolinhasSemana). */
  days: z.array(z.object({ date: dateSchema, state: dayStateSchema })).length(7),
});

export const currentStreakSchema = z.object({
  days: z.number().int(),
  keptToday: z.boolean(),
  /** Tem ofensiva, hoje é dia ativo e ainda não houve registro. */
  atRisk: z.boolean(),
});

export const habitTodaySchema = z.object({
  date: dateSchema,
  /** Tudo que entrou hoje (vai para o histórico, sem teto). */
  points: z.number().int(),
  goal: z.number().int(),
  /** 0 a 1: pontos até a meta / meta. */
  progress: z.number().min(0).max(1),
  /** Pontos acima da meta ("+2 extras no histórico"). */
  extraPoints: z.number().int(),
  keptToday: z.boolean(),
  metGoal: z.boolean(),
  /** Hoje está fora dos dias ativos: a ofensiva não quebra. */
  restDay: z.boolean(),
});

export const habitSchema = z.object({
  id: idSchema,
  name: z.string(),
  icon: z.string().nullable(),
  color: z.string().nullable(),
  dailyGoal: z.number().int(),
  activeWeekdays: z.array(weekdaySchema),
  archived: z.boolean(),
  archivedAt: instantSchema.nullable(),
  createdByAi: z.boolean(),
  createdAt: instantSchema,
  today: habitTodaySchema,
  streak: currentStreakSchema,
  week: weekSummarySchema,
});

/** `GET /habits?status=active|archived|all` (padrão `active`). */
export const habitListQuerySchema = z.object({
  status: z.enum(["active", "archived", "all"]).default("active"),
});

/** Ordem: ativos hoje primeiro, depois os de folga hoje; dentro de cada grupo, por criação. */
export const habitListResponseSchema = z.object({
  habits: z.array(habitSchema),
  /** Para o link "Arquivados (n)". */
  archivedCount: z.number().int(),
});

const habitNameSchema = z.string().trim().min(1).max(80);
const habitIconSchema = z.string().trim().min(1).max(40).nullable();
const habitColorSchema = z.string().trim().min(1).max(40).nullable();
const activeWeekdaysSchema = z.array(weekdaySchema).min(1).max(7);
const dailyGoalSchema = z.number().int().min(1).max(99);

/** `POST /habits`. Padrões: todos os dias ativos, meta 4. */
export const createHabitRequestSchema = z.object({
  name: habitNameSchema,
  icon: habitIconSchema.optional(),
  color: habitColorSchema.optional(),
  activeWeekdays: activeWeekdaysSchema.optional(),
  dailyGoal: dailyGoalSchema.optional(),
});

/**
 * `PATCH /habits/:id`. Meta e dias ativos valem de hoje em diante (o passado usa a
 * configuração da época).
 */
export const updateHabitRequestSchema = z
  .object({
    name: habitNameSchema.optional(),
    icon: habitIconSchema.optional(),
    color: habitColorSchema.optional(),
    activeWeekdays: activeWeekdaysSchema.optional(),
    dailyGoal: dailyGoalSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nada para mudar.");

/** Resposta de criar (201), editar, arquivar e desarquivar. */
export const habitResponseSchema = z.object({ habit: habitSchema });

/** O que conta para o hábito ("O que conta para este hábito"). */
export const habitLinkSchema = z.object({
  itemId: idSchema,
  title: z.string(),
  type: z.enum(["event", "activity"]),
  recurring: z.boolean(),
  difficulty: difficultySchema,
});

/** `GET /habits/:id`. */
export const habitDetailResponseSchema = z.object({
  habit: habitSchema,
  links: z.array(habitLinkSchema),
});

/* ---------------------------------------------------------- registro avulso */

/** `POST /habits/:id/entries`: algo feito fora da agenda ("corri 30 min"). */
export const createEntryRequestSchema = z.object({
  difficulty: difficultySchema,
  /** Padrão: hoje. Nunca futuro. Antes de ontem só corrige o histórico (sem ofensiva). */
  date: dateSchema.optional(),
  description: z.string().trim().max(200).nullable().optional(),
});

/** `PATCH /habits/:id/entries/:entryId` ("Adicionar descrição"). */
export const updateEntryRequestSchema = z.object({
  description: z.string().trim().max(200).nullable(),
});

export const entryParamsSchema = z.object({ id: idSchema, entryId: idSchema });

export const entrySchema = z.object({
  id: idSchema,
  habitId: idSchema,
  origin: z.enum(["occurrence", "quick"]),
  date: dateSchema,
  difficulty: difficultySchema,
  points: z.number().int(),
  description: z.string().nullable(),
  /** Hoje/ontem na hora do registro: conta para ofensiva, meta e recordes. */
  countsForStreak: z.boolean(),
  createdAt: instantSchema,
});

/** Resposta de criar (201) e editar o avulso. */
export const entryResponseSchema = z.object({ entry: entrySchema, habit: habitSchema });

/** `DELETE /habits/:id/entries/:entryId` (desfazer). */
export const deleteEntryResponseSchema = z.object({ habit: habitSchema });

/* ---------------------------------------------------------- calendário/ofensiva */

/** `?month=AAAA-MM` (padrão: o mês de hoje). */
export const calendarQuerySchema = z.object({ month: monthSchema.optional() });

export const sequenceSchema = z.object({
  days: z.number().int(),
  start: dateSchema,
  end: dateSchema,
});

/**
 * `GET /habits/:id/calendar` (escopo `habit`) e `GET /streak` (escopo `general`: dia
 * mantido com 1 registro em qualquer hábito ativo; meta = todos os ativos bateram).
 */
export const streakCalendarResponseSchema = z.object({
  scope: z.enum(["habit", "general"]),
  habitId: idSchema.nullable(),
  month: monthSchema,
  today: dateSchema,
  /** Todos os dias do mês. `points` só no escopo `habit` (histórico do dia). */
  days: z.array(
    z.object({ date: dateSchema, state: dayStateSchema, points: z.number().int().nullable() }),
  ),
  counters: z.object({
    daysWithGoal: z.number().int(),
    /** Dias com a ofensiva mantida (inclui os de meta). */
    daysKept: z.number().int(),
    /** Este mês é o melhor (chip "RECORDE"). */
    recordDaysWithGoal: z.boolean(),
    recordDaysKept: z.boolean(),
  }),
  keptToday: z.boolean(),
  metGoalToday: z.boolean(),
  restToday: z.boolean(),
  /** Ofensiva atual; `start`/`end` = primeiro e último dia mantido da sequência (faixa). */
  currentStreak: currentStreakSchema.extend({
    start: dateSchema.nullable(),
    end: dateSchema.nullable(),
  }),
  week: weekSummarySchema,
  records: z.object({
    longestStreak: sequenceSchema.nullable(),
    bestWeek: z
      .object({ weekStart: dateSchema, activeDays: z.number().int(), daysWithGoal: z.number().int() })
      .nullable(),
  }),
});

/* ---------------------------------------------------------- histórico no período */

/** Histórico (`historicoDosHabitos`, usado pelo MCP `get_habit_history`): até 366 dias. */
export const MAX_DIAS_DO_HISTORICO = 366;

/** Sem `habitId` = geral (todos os hábitos, inclusive arquivados nos dias em que valiam). */
export const habitHistoryQuerySchema = z.object({
  habitId: idSchema.optional(),
  from: dateSchema,
  to: dateSchema,
});

export const habitHistoryResponseSchema = z.object({
  scope: z.enum(["habit", "general"]),
  habitId: idSchema.nullable(),
  habitName: z.string().nullable(),
  from: dateSchema,
  to: dateSchema,
  today: dateSchema,
  timezone: z.string(),
  days: z.array(
    z.object({
      date: dateSchema,
      state: dayStateSchema,
      /** Pontos do histórico no dia (geral: soma de todos os hábitos). */
      points: z.number().int(),
      /** Meta vigente no dia (só escopo `habit`). */
      goal: z.number().int().nullable(),
      kept: z.boolean(),
      metGoal: z.boolean(),
    }),
  ),
  totals: z.object({
    points: z.number().int(),
    daysKept: z.number().int(),
    daysWithGoal: z.number().int(),
  }),
  currentStreak: currentStreakSchema.extend({
    start: dateSchema.nullable(),
    end: dateSchema.nullable(),
  }),
  /** Recordes de toda a história até hoje (não só do período). */
  records: z.object({
    longestStreak: sequenceSchema.nullable(),
    bestWeek: z
      .object({ weekStart: dateSchema, activeDays: z.number().int(), daysWithGoal: z.number().int() })
      .nullable(),
  }),
});

export type HabitHistoryQuery = z.infer<typeof habitHistoryQuerySchema>;
export type HabitHistoryResponse = z.infer<typeof habitHistoryResponseSchema>;
export type DayState = z.infer<typeof dayStateSchema>;
export type WeekSummary = z.infer<typeof weekSummarySchema>;
export type Habit = z.infer<typeof habitSchema>;
export type HabitListQuery = z.infer<typeof habitListQuerySchema>;
export type HabitListResponse = z.infer<typeof habitListResponseSchema>;
export type CreateHabitRequest = z.infer<typeof createHabitRequestSchema>;
export type UpdateHabitRequest = z.infer<typeof updateHabitRequestSchema>;
export type HabitResponse = z.infer<typeof habitResponseSchema>;
export type HabitLink = z.infer<typeof habitLinkSchema>;
export type HabitDetailResponse = z.infer<typeof habitDetailResponseSchema>;
export type CreateEntryRequest = z.infer<typeof createEntryRequestSchema>;
export type UpdateEntryRequest = z.infer<typeof updateEntryRequestSchema>;
export type Entry = z.infer<typeof entrySchema>;
export type EntryResponse = z.infer<typeof entryResponseSchema>;
export type StreakCalendarResponse = z.infer<typeof streakCalendarResponseSchema>;
