import { type DayState, habitHistoryResponseSchema, MAX_DIAS_DO_HISTORICO } from "@lifelogs/shared";
import { historicoDosHabitos } from "../../dominio/habitos/index.js";
import { validarSaida } from "../../lib/saida.js";
import { dataSchema, habitIdSchema } from "../entradas.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { dia, dias, pts } from "../formato.js";

const ESTADO: Record<DayState, string> = {
  goalMet: "meta batida",
  kept: "ofensiva mantida",
  pending: "pendente (hoje, sem registro ainda)",
  missed: "sem registro (quebrou a ofensiva)",
  rest: "folga",
  beforeStart: "antes do início",
  future: "futuro",
};

export const getHabitHistory = definirFerramenta({
  nome: "get_habit_history",
  titulo: "Histórico de hábitos",
  descricao:
    `Histórico de from a to (até ${MAX_DIAS_DO_HISTORICO} dias): pontos por dia, meta batida, ofensiva ` +
    "mantida, totais do período, ofensiva atual e recordes (maior ofensiva, melhor semana). Com habitId, " +
    "um hábito; sem, o geral (todos os hábitos: 1 item mantém o dia; meta = todos os ativos bateram).",
  entrada: {
    habitId: habitIdSchema.optional().describe("Omita para o histórico geral."),
    from: dataSchema.describe("Primeiro dia, AAAA-MM-DD."),
    to: dataSchema.describe("Último dia, AAAA-MM-DD (inclusive)."),
  },
  tipo: "leitura",
  async executar(ctx, { habitId, from, to }) {
    const h = validarSaida(
      habitHistoryResponseSchema,
      await historicoDosHabitos(ctx, { habitoId: habitId, de: from, ate: to }),
    );
    const titulo = h.scope === "habit" ? `"${h.habitName}" (habitId=${h.habitId})` : "geral (todos os hábitos)";
    const c = h.currentStreak;
    const r = h.records;
    const linhas = [
      `Histórico ${titulo} · ${dia(h.from)} a ${dia(h.to)} · hoje ${dia(h.today)} · fuso ${h.timezone}`,
      `No período: ${pts(h.totals.points)} · ofensiva mantida em ${dias(h.totals.daysKept)} · ` +
        `meta batida em ${dias(h.totals.daysWithGoal)}`,
      `Ofensiva atual: ${dias(c.days)}` +
        (c.start && c.end ? ` (${c.start} a ${c.end})` : "") +
        (c.keptToday ? ", mantida hoje" : c.atRisk ? ", em risco hoje" : ""),
      "Recordes: " +
        (r.longestStreak
          ? `maior ofensiva ${dias(r.longestStreak.days)} (${r.longestStreak.start} a ${r.longestStreak.end})`
          : "sem ofensiva ainda") +
        (r.bestWeek
          ? ` · melhor semana ${r.bestWeek.weekStart}: meta em ${r.bestWeek.daysWithGoal} de ${r.bestWeek.activeDays} dias ativos`
          : ""),
      "",
      "## Por dia",
    ];
    const mostrados = h.days.filter((d) => d.points > 0 || (d.state !== "beforeStart" && d.state !== "future"));
    for (const d of mostrados) {
      const pontos = d.goal !== null ? `${d.points}/${d.goal} pts` : pts(d.points);
      linhas.push(`- ${dia(d.date)}: ${pontos} · ${ESTADO[d.state]}`);
    }
    if (mostrados.length < h.days.length) linhas.push("Dias antes do início ou futuros sem pontos não aparecem.");
    return { texto: linhas.join("\n") };
  },
});

export const registrarGetHabitHistory = registrador(getHabitHistory);
