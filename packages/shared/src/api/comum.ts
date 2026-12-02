import { z } from "zod";

/**
 * Peças comuns dos contratos da API REST (fronteira em inglês). Datas de calendário do
 * usuário são `AAAA-MM-DD` (sem hora nem fuso: o dia no fuso da conta); instantes são
 * ISO 8601 em UTC; hora de parede é `HH:MM`.
 */

function dataExiste(valor: string): boolean {
  const [ano, mes, dia] = valor.split("-").map(Number) as [number, number, number];
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/** Dia do calendário, `AAAA-MM-DD`, que existe (`2026-02-30` não passa). */
export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD")
  .refine(dataExiste, "Data inexistente");

/** Mês, `AAAA-MM`. */
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use AAAA-MM");

/** Hora de parede, `HH:MM` (00:00 a 23:59). */
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (00:00 a 23:59)");

export const idSchema = z.string().uuid();

/** Instante ISO 8601 (saída). */
export const instantSchema = z.string().datetime({ offset: true });

/** 0 = domingo … 6 = sábado. Semanas da interface começam na segunda. */
export const weekdaySchema = z.number().int().min(0).max(6);

/** Fácil 1 · média 2 · difícil 3 pontos. */
export const difficultySchema = z.enum(["easy", "medium", "hard"]);

export const idParamsSchema = z.object({ id: idSchema });

export type Difficulty = z.infer<typeof difficultySchema>;
