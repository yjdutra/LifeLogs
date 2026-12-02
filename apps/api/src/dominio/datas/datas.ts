/**
 * Dias do calendário e hora de parede no fuso do usuário. Funções puras.
 *
 * Feito à mão sobre `Intl.DateTimeFormat`, sem biblioteca: o domínio só precisa de
 * aritmética de dias civis (que é UTC por construção) e de duas conversões com fuso
 * (dia + hora local → instante, e instante → dia/hora local). O `Temporal` ainda não
 * existe no Node 24, e uma dependência a mais não pagaria essas ~100 linhas.
 */

/** Dia do calendário, `AAAA-MM-DD`, sem hora nem fuso. */
export type DataCivil = string;

/** 0 = domingo … 6 = sábado. */
export type DiaDaSemana = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const MINUTOS_NO_DIA = 1440;
const DIA_MS = 86_400_000;
const MINUTO_MS = 60_000;

const FORMATO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Confere formato e existência (`2026-02-30` não é data). */
export function ehDataCivil(valor: string): boolean {
  const m = FORMATO.exec(valor);
  if (!m) return false;
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasNoMes(ano, mes);
}

function partes(data: DataCivil): [number, number, number] {
  const m = FORMATO.exec(data);
  if (!m) throw new RangeError(`Data fora do formato AAAA-MM-DD: ${data}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Dias desde 1970-01-01. Base de toda a aritmética de dias. */
export function numeroDoDia(data: DataCivil): number {
  const [ano, mes, dia] = partes(data);
  return Math.round(Date.UTC(ano, mes - 1, dia) / DIA_MS);
}

export function dataDoNumero(numero: number): DataCivil {
  return new Date(numero * DIA_MS).toISOString().slice(0, 10);
}

export function montarData(ano: number, mes: number, dia: number): DataCivil {
  return dataDoNumero(Math.round(Date.UTC(ano, mes - 1, dia) / DIA_MS));
}

export function anoMes(data: DataCivil): { ano: number; mes: number; dia: number } {
  const [ano, mes, dia] = partes(data);
  return { ano, mes, dia };
}

export function somarDias(data: DataCivil, n: number): DataCivil {
  return dataDoNumero(numeroDoDia(data) + n);
}

/** `ate - de`, em dias (negativo se `ate` vem antes). */
export function diasEntre(de: DataCivil, ate: DataCivil): number {
  return numeroDoDia(ate) - numeroDoDia(de);
}

export function diaDaSemana(data: DataCivil): DiaDaSemana {
  // 1970-01-01 foi quinta (4).
  return ((((numeroDoDia(data) + 4) % 7) + 7) % 7) as DiaDaSemana;
}

/** `mes` de 1 a 12. */
export function diasNoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

/** A segunda-feira da semana de `data`. Semanas vão de segunda a domingo. */
export function segundaDaSemana(data: DataCivil): DataCivil {
  return somarDias(data, -((diaDaSemana(data) + 6) % 7));
}

export function menorData(a: DataCivil, b: DataCivil): DataCivil {
  return a <= b ? a : b;
}

export function maiorData(a: DataCivil, b: DataCivil): DataCivil {
  return a >= b ? a : b;
}

/* --------------------------------------------------------------------- fuso */

const formatadores = new Map<string, Intl.DateTimeFormat>();

function formatador(fuso: string): Intl.DateTimeFormat {
  let f = formatadores.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: fuso,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatadores.set(fuso, f);
  }
  return f;
}

/** Fuso IANA que o `Intl` reconhece. */
export function ehFusoValido(fuso: string): boolean {
  try {
    formatador(fuso);
    return true;
  } catch {
    return false;
  }
}

/** O relógio de parede de `fuso` no instante, reescrito como se fosse UTC. */
function relogioComoUtc(instante: number, fuso: string): number {
  const valores: Record<string, number> = {};
  for (const p of formatador(fuso).formatToParts(new Date(instante))) {
    if (p.type !== "literal") valores[p.type] = Number(p.value);
  }
  const v = (k: string) => valores[k] ?? 0;
  return Date.UTC(v("year"), v("month") - 1, v("day"), v("hour") % 24, v("minute"), v("second"));
}

/** Deslocamento do fuso (ms) no instante: relógio local − UTC. */
function deslocamento(instante: number, fuso: string): number {
  return relogioComoUtc(instante, fuso) - instante;
}

/**
 * O instante em que o relógio de `fuso` marca `data` às `minutos` (desde 00:00).
 * `minutos` pode passar de 1440: soma dias (fim de evento que cruza a meia-noite).
 *
 * Horário de verão, como o Google Agenda e a RFC 5545:
 * - **hora que não existe** (o relógio pula): vale o deslocamento de antes do pulo,
 *   então 02:30 em Nova York no dia da virada vira 03:30;
 * - **hora repetida** (o relógio volta): fica a primeira das duas.
 */
export function instanteLocal(data: DataCivil, minutos: number, fuso: string): Date {
  if (!Number.isInteger(minutos) || minutos < 0) {
    throw new RangeError(`Minutos inválidos: ${minutos}`);
  }
  const dia = somarDias(data, Math.floor(minutos / MINUTOS_NO_DIA));
  const resto = minutos % MINUTOS_NO_DIA;
  const [ano, mes, d] = partes(dia);
  const alvo = Date.UTC(ano, mes - 1, d, 0, resto);

  // O deslocamento antes e depois da virada mais próxima: um dia de folga para cada lado.
  const antes = alvo - deslocamento(alvo - DIA_MS, fuso);
  const depois = alvo - deslocamento(alvo + DIA_MS, fuso);
  const validos = [antes, depois].filter((t) => relogioComoUtc(t, fuso) === alvo);
  if (validos.length > 0) return new Date(Math.min(...validos));
  // No buraco do pulo: o deslocamento de antes da virada.
  return new Date(antes);
}

/** O dia local de um instante em `fuso`. */
export function dataLocal(instante: Date, fuso: string): DataCivil {
  return new Date(relogioComoUtc(instante.getTime(), fuso)).toISOString().slice(0, 10);
}

/** Minutos desde 00:00 local de um instante em `fuso` (segundos caem). */
export function minutosLocais(instante: Date, fuso: string): number {
  const local = relogioComoUtc(instante.getTime(), fuso);
  return Math.floor((((local % DIA_MS) + DIA_MS) % DIA_MS) / MINUTO_MS);
}

/** `HH:MM` dos minutos desde 00:00. */
export function formatarHora(minutos: number): string {
  const h = Math.floor(minutos / 60) % 24;
  const m = minutos % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
