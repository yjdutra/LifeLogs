import type { DayState, StreakCalendarResponse, WeekSummary } from "@lifelogs/shared";
import { type DataCivil, diasNoMes, montarData, segundaDaSemana, somarDias } from "../datas/index.js";
import {
  type Calendario,
  estadoDoDia,
  maiorOfensiva,
  melhorSemana,
  ofensivaAtual,
  semana,
  sequenciaAtual,
} from "./ofensiva.js";

/**
 * O que as telas de ofensiva (por hábito e geral) mostram, a partir de um `Calendario`.
 * Funções puras: a camada de banco monta o calendário e chama estas.
 */

/** Estado do dia na API. Dia futuro fora dos dias ativos vira `rest` (folga já marcada). */
export function estadoNaApi(cal: Calendario, data: DataCivil, hoje: DataCivil): DayState {
  if (data > hoje) return cal.dia(data).ativo ? "future" : "rest";
  switch (estadoDoDia(cal, data, hoje)) {
    case "metaBatida":
      return "goalMet";
    case "ofensivaMantida":
      return "kept";
    case "pendente":
      return "pending";
    case "nada":
      return "missed";
    case "inativo":
      return "rest";
    case "antesDoInicio":
      return "beforeStart";
    case "futuro":
      return "future";
  }
}

/** A semana de hoje (segunda a domingo): "x de y dias com meta" e as bolinhas. */
export function semanaNaApi(cal: Calendario, hoje: DataCivil): WeekSummary {
  const s = semana(cal, hoje);
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(segundaDaSemana(hoje), i));
  return {
    weekStart: s.segunda,
    activeDays: s.diasAtivos,
    daysWithGoal: s.diasComMeta,
    days: dias.map((date) => ({ date, state: estadoNaApi(cal, date, hoje) })),
  };
}

/** `AAAA-MM` do dia. */
export const mesDe = (data: DataCivil): string => data.slice(0, 7);

/** Os dias do mês `AAAA-MM`. */
export function diasDoMes(mes: string): DataCivil[] {
  const [ano, m] = mes.split("-").map(Number) as [number, number];
  return Array.from({ length: diasNoMes(ano, m) }, (_, i) => montarData(ano, m, i + 1));
}

/** Contagem de um dia para os contadores do mês. */
function contar(cal: Calendario, data: DataCivil) {
  const d = cal.dia(data);
  return { mantido: d.manteve ? 1 : 0, meta: d.manteve && d.bateuMeta ? 1 : 0 };
}

/**
 * O mês pedido no formato de `GET /habits/:id/calendar` e `GET /streak`: estado de cada
 * dia, contadores (com "recorde" quando é o melhor mês de toda a história), ofensiva
 * atual com início/fim, semana e recordes. `pontosDoDia` só no escopo do hábito.
 */
export function calendarioDoMes(
  cal: Calendario,
  mes: string,
  hoje: DataCivil,
  pontosDoDia: ((data: DataCivil) => number) | null,
): Omit<StreakCalendarResponse, "scope" | "habitId"> {
  const dias = diasDoMes(mes);
  let daysKept = 0;
  let daysWithGoal = 0;
  for (const data of dias) {
    if (data > hoje) break;
    const c = contar(cal, data);
    daysKept += c.mantido;
    daysWithGoal += c.meta;
  }

  // Melhor mês da história (o pedido incluído), para o chip "RECORDE".
  let maxKept = daysKept;
  let maxGoal = daysWithGoal;
  if (cal.inicio <= hoje) {
    const porMes = new Map<string, { mantido: number; meta: number }>();
    for (let data = cal.inicio; data <= hoje; data = somarDias(data, 1)) {
      const c = contar(cal, data);
      const acc = porMes.get(mesDe(data)) ?? { mantido: 0, meta: 0 };
      acc.mantido += c.mantido;
      acc.meta += c.meta;
      porMes.set(mesDe(data), acc);
    }
    for (const acc of porMes.values()) {
      maxKept = Math.max(maxKept, acc.mantido);
      maxGoal = Math.max(maxGoal, acc.meta);
    }
  }

  const dHoje = cal.dia(hoje);
  const atual = ofensivaAtual(cal, hoje);
  const sequencia = sequenciaAtual(cal, hoje);
  const recorde = maiorOfensiva(cal, hoje);
  const melhor = melhorSemana(cal, hoje);

  return {
    month: mes,
    today: hoje,
    days: dias.map((date) => ({
      date,
      state: estadoNaApi(cal, date, hoje),
      points: pontosDoDia ? pontosDoDia(date) : null,
    })),
    counters: {
      daysWithGoal,
      daysKept,
      recordDaysWithGoal: daysWithGoal > 0 && daysWithGoal >= maxGoal,
      recordDaysKept: daysKept > 0 && daysKept >= maxKept,
    },
    keptToday: dHoje.manteve,
    metGoalToday: dHoje.manteve && dHoje.bateuMeta,
    restToday: !dHoje.ativo && !dHoje.manteve,
    currentStreak: {
      days: atual.dias,
      keptToday: atual.hojeFeito,
      atRisk: atual.emRisco,
      start: sequencia?.inicio ?? null,
      end: sequencia?.fim ?? null,
    },
    week: semanaNaApi(cal, hoje),
    records: {
      longestStreak: recorde ? { days: recorde.dias, start: recorde.inicio, end: recorde.fim } : null,
      bestWeek: melhor
        ? { weekStart: melhor.segunda, activeDays: melhor.diasAtivos, daysWithGoal: melhor.diasComMeta }
        : null,
    },
  };
}
