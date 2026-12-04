import {
  dateSchema,
  difficultySchema,
  idSchema,
  type Recurrence,
  recurrenceSchema,
  reminderMinutesSchema,
  scopeSchema,
  timeSchema,
} from "@lifelogs/shared";
import { z, ZodError } from "zod";

/**
 * Peças de entrada comuns às ferramentas, na forma que um modelo erra menos: dias da
 * semana por sigla (pt ou en) em vez de número, repetição num objeto plano. A conversão
 * para o contrato da API (`@lifelogs/shared`) acontece aqui, na fronteira; quem valida
 * de verdade é o schema da API e o domínio.
 */

/** Na ordem de `diaDaSemana` (0 = domingo). */
export const SIGLAS_DOS_DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"] as const;
const SIGLAS_EN = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

const DIA_DA_SIGLA: Readonly<Record<string, number>> = {
  ...Object.fromEntries(SIGLAS_DOS_DIAS.map((s, i) => [s, i])),
  ...Object.fromEntries(SIGLAS_EN.map((s, i) => [s, i])),
  "sáb": 6,
};

export const siglaDoDiaSchema = z
  .enum([...SIGLAS_DOS_DIAS, "sáb", ...SIGLAS_EN])
  .describe("Dia da semana por sigla: seg ter qua qui sex sab dom (ou mon tue wed thu fri sat sun).");

export const diasDaSemanaSchema = z.array(siglaDoDiaSchema).min(1).max(7);

/** `["sex", "seg", "mon"]` → `[1, 5]`: sem repetir, em ordem. */
export function diasDasSiglas(siglas: readonly string[]): number[] {
  return [...new Set(siglas.map((s) => DIA_DA_SIGLA[s.toLowerCase()]!))].sort((a, b) => a - b);
}

export const diaDaSigla = (sigla: string): number => DIA_DA_SIGLA[sigla.toLowerCase()]!;

export const dataSchema = dateSchema.describe("Data AAAA-MM-DD no fuso do usuário.");
export const horaSchema = timeSchema.describe("Hora HH:MM no fuso do usuário.");
export const itemIdSchema = idSchema.describe("itemId do item da agenda (vem de get_today/list_agenda/create_*).");
export const habitIdSchema = idSchema.describe("habitId (vem de list_habits/create_habit).");
export const dataDaOcorrenciaSchema = dateSchema.describe(
  "Data ORIGINAL da ocorrência (o date= das leituras), AAAA-MM-DD; não muda quando a ocorrência é movida.",
);
export const escopoSchema = scopeSchema.describe(
  "Só em série: this = só esta ocorrência · following = esta e as seguintes · all = todas (não mexe no passado). Padrão this.",
);
/** O que o agente precisa saber do lembrete, nas criações e na edição. */
const SOBRE_O_LEMBRETE =
  "Lembrete por push no celular do usuário N minutos antes do início: 0 = na hora, até 1440 (1 dia). " +
  "Só item com hora (startTime); sem hora é recusado. O envio pode atrasar até ~1 min.";

export const lembreteSchema = reminderMinutesSchema
  .nullable()
  .describe(`${SOBRE_O_LEMBRETE} Omita ou null = sem lembrete (padrão).`);

export const lembreteDaEdicaoSchema = reminderMinutesSchema
  .nullable()
  .describe(
    `${SOBRE_O_LEMBRETE} null = tira o lembrete. Segue occurrenceDate/scope como o título: this = só ` +
      "esta ocorrência, following = desta em diante, all = a série. Para tirar a hora (startTime null) " +
      "de item com lembrete, mande reminderMinutesBefore null junto.",
  );

export const dificuldadeSchema = difficultySchema.describe("easy = fácil, 1 ponto · medium = média, 2 · hard = difícil, 3.");

export const vinculosSchema = z
  .array(z.object({ habitId: habitIdSchema, difficulty: dificuldadeSchema }))
  .max(20)
  .describe("Hábitos para os quais o item conta, cada um com a sua dificuldade (vários por item).");

export const repeticaoSchema = z
  .object({
    frequency: z
      .enum(["daily", "weekly", "monthlyDay", "monthlyWeek"])
      .describe(
        "daily = todo dia (ou a cada N dias) · weekly = dias da semana (ou a cada N semanas) · " +
          "monthlyDay = todo mês no dia N · monthlyWeek = todo mês na Nª (ou última) semana, num dia da semana.",
      ),
    interval: z.number().int().min(1).max(999).optional().describe("A cada N dias/semanas/meses. Padrão 1."),
    weekdays: diasDaSemanaSchema
      .optional()
      .describe("weekly: os dias, ex.: [\"seg\",\"qua\",\"sex\"]; dias úteis = seg a sex; semanal = 1 dia."),
    monthDay: z.number().int().min(1).max(31).optional().describe("monthlyDay: o dia do mês (meses sem esse dia são pulados)."),
    weekOfMonth: z
      .number()
      .int()
      .min(-1)
      .max(5)
      .optional()
      .describe("monthlyWeek: 1 a 5 = 1ª a 5ª semana; -1 = última."),
    weekday: siglaDoDiaSchema.optional().describe("monthlyWeek: o dia da semana, ex.: \"ter\" (2ª terça)."),
    until: dataSchema.optional().describe("Fim: repete até esta data (inclusive)."),
    count: z.number().int().min(1).max(9999).optional().describe("Fim: repete N vezes."),
  })
  .describe(
    "Repetição. Omita para item único. Sem until nem count, repete para sempre. " +
      "Exemplos: {frequency:\"daily\"} · {frequency:\"weekly\",weekdays:[\"seg\",\"qua\"]} · " +
      "{frequency:\"weekly\",interval:2,weekdays:[\"sex\"]} · {frequency:\"monthlyDay\",monthDay:15} · " +
      "{frequency:\"monthlyWeek\",weekOfMonth:2,weekday:\"ter\"} · {frequency:\"monthlyWeek\",weekOfMonth:-1,weekday:\"sex\",count:6}.",
  );

export type Repeticao = z.infer<typeof repeticaoSchema>;

function erroEm(campo: string, message: string): ZodError {
  return new ZodError([{ code: "custom", path: ["repeat", campo], message }]);
}

/** Repetição do MCP → regra da API, validada pelo `recurrenceSchema`. */
export function regraDaRepeticao(r: Repeticao): Recurrence {
  if (r.until !== undefined && r.count !== undefined) throw erroEm("count", "use until OU count, não os dois");
  const end =
    r.until !== undefined
      ? { type: "until" as const, date: r.until }
      : r.count !== undefined
        ? { type: "count" as const, count: r.count }
        : { type: "never" as const };
  const interval = r.interval ?? 1;
  switch (r.frequency) {
    case "daily":
      return recurrenceSchema.parse({ frequency: "daily", interval, end });
    case "weekly":
      if (!r.weekdays) throw erroEm("weekdays", "obrigatório em weekly (ex.: [\"seg\",\"qua\"])");
      return recurrenceSchema.parse({ frequency: "weekly", interval, weekdays: diasDasSiglas(r.weekdays), end });
    case "monthlyDay":
      if (r.monthDay === undefined) throw erroEm("monthDay", "obrigatório em monthlyDay");
      return recurrenceSchema.parse({ frequency: "monthlyDay", interval, monthDay: r.monthDay, end });
    case "monthlyWeek":
      if (r.weekOfMonth === undefined || r.weekOfMonth === 0) {
        throw erroEm("weekOfMonth", "obrigatório em monthlyWeek: 1 a 5, ou -1 = última");
      }
      if (r.weekday === undefined) throw erroEm("weekday", "obrigatório em monthlyWeek (ex.: \"ter\")");
      return recurrenceSchema.parse({
        frequency: "monthlyWeek",
        interval,
        weekOfMonth: r.weekOfMonth,
        weekday: diaDaSigla(r.weekday),
        end,
      });
  }
}
