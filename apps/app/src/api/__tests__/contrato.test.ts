import type { Habit, Occurrence, StreakCalendarResponse, TodayResponse } from "@lifelogs/shared";
import { PASSWORD_MIN_LENGTH, PUSH_CHANNEL_REMINDERS } from "@lifelogs/shared";

import {
  CANAL_LEMBRETES,
  calendarioDaApi,
  dadosDaApi,
  habitoDaApi,
  itemDaApi,
  marcadoresDaApi,
  registroParaApi,
  ROTAS,
  SENHA_MINIMA,
  statusDaApi,
} from "../contrato";

/** Adaptadores do contrato da API (`@lifelogs/shared`) para o formato das telas. */

const ID = "11111111-1111-4111-8111-111111111111";
const H = "22222222-2222-4222-8222-222222222222";

const semana = (estado: Habit["week"]["days"][number]["state"]): Habit["week"] => ({
  weekStart: "2026-11-30",
  activeDays: 7,
  daysWithGoal: 1,
  days: ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"].map(
    (date, i) => ({ date, state: i < 2 ? "goalMet" : i === 2 ? estado : "future" }),
  ),
});

const habito: Habit = {
  id: H,
  name: "Inglês",
  icon: "polvo",
  color: "azul",
  dailyGoal: 4,
  activeWeekdays: [0, 1, 2, 3, 4, 5, 6],
  archived: false,
  archivedAt: null,
  createdByAi: false,
  createdAt: "2026-11-01T10:00:00.000Z",
  today: { date: "2026-12-02", points: 3, goal: 4, progress: 0.75, extraPoints: 0, keptToday: true, metGoal: false, restDay: false },
  streak: { days: 12, keptToday: true, atRisk: false },
  week: semana("kept"),
};

const ocorrencia = (o: Partial<Occurrence> = {}): Occurrence => ({
  key: `${ID}:2026-12-01`,
  itemId: ID,
  originalDate: "2026-12-01",
  date: "2026-12-02",
  lastDay: "2026-12-02",
  type: "event",
  title: "Academia",
  description: "",
  startTime: "18:00",
  endTime: "19:30",
  durationMinutes: 90,
  durationDays: 1,
  allDay: false,
  startsAt: "2026-12-02T21:00:00.000Z",
  endsAt: "2026-12-02T22:30:00.000Z",
  status: "pending",
  recorded: false,
  recordedAt: null,
  recordedByAi: false,
  links: [{ habitId: H, habitName: "Inglês", icon: "polvo", color: "azul", difficulty: "hard", points: 3, habitArchived: false }],
  recurring: true,
  recurrence: { frequency: "weekly", interval: 1, weekdays: [1, 3], end: { type: "never" } },
  reminderMinutesBefore: null,
  moved: true,
  createdByAi: true,
  cardId: null,
  ...o,
});

const calendario: StreakCalendarResponse = {
  scope: "general",
  habitId: null,
  month: "2026-12",
  today: "2026-12-02",
  days: [
    { date: "2026-12-01", state: "goalMet", points: null },
    { date: "2026-12-02", state: "pending", points: null },
  ],
  counters: { daysWithGoal: 1, daysKept: 1, recordDaysWithGoal: true, recordDaysKept: false },
  keptToday: false,
  metGoalToday: false,
  restToday: false,
  currentStreak: { days: 5, keptToday: false, atRisk: true, start: "2026-11-27", end: "2026-12-01" },
  week: semana("pending"),
  records: { longestStreak: { days: 5, start: "2026-11-27", end: "2026-12-01" }, bestWeek: null },
};

describe("constantes", () => {
  it("SENHA_MINIMA acompanha o PASSWORD_MIN_LENGTH do shared", () => {
    expect(SENHA_MINIMA).toBe(PASSWORD_MIN_LENGTH);
  });

  it("o canal dos lembretes é o mesmo que a API põe no push", () => {
    expect(CANAL_LEMBRETES).toBe(PUSH_CHANNEL_REMINDERS);
  });

  it("rotas com data e escopo", () => {
    expect(ROTAS.registro(ID, "2026-12-01")).toBe(`/items/${ID}/occurrences/2026-12-01/record`);
    expect(ROTAS.excluirItem(ID, "this", "2026-12-01")).toBe(`/items/${ID}?scope=this&occurrenceDate=2026-12-01`);
    expect(ROTAS.excluirItem(ID, "all")).toBe(`/items/${ID}?scope=all`);
  });
});

describe("ocorrência → Item", () => {
  it("a chave é a da API (item + data original), não a data em que ela cai", () => {
    const i = itemDaApi(ocorrencia());
    expect(i).toMatchObject({
      id: ID,
      chave: `${ID}:2026-12-01`,
      dataOriginal: "2026-12-01",
      data: "2026-12-02",
      tipo: "evento",
      inicio: 18 * 60,
      fim: 19 * 60 + 30,
      serie: true,
      movida: true,
      criadoPorIA: true,
      vinculos: [{ habitoId: H, dificuldade: "dificil", pontos: 3 }],
      regra: { frequencia: "semanal", intervalo: 1, diasDaSemana: [1, 3], fim: { tipo: "nunca" } },
    });
  });

  it("status: missed é 'faltou' na atividade e 'não fui' no evento", () => {
    expect(statusDaApi("missed", "activity")).toBe("faltou");
    expect(statusDaApi("missed", "event")).toBe("naoFui");
    expect(statusDaApi("noRecord", "event")).toBe("semRegistro");
    expect(statusDaApi("went", "event")).toBe("fui");
    expect(statusDaApi("done", "activity")).toBe("concluida");
  });

  it("o toque vira registro; voltar a pendente/faltou/sem registro apaga o registro", () => {
    expect(registroParaApi("concluida")).toBe("done");
    expect(registroParaApi("fui")).toBe("went");
    expect(registroParaApi("naoFui")).toBe("missed");
    for (const s of ["pendente", "faltou", "semRegistro"] as const) expect(registroParaApi(s)).toBeNull();
  });

  it("lembrete: minutos antes vira `lembrete`; nulo = sem lembrete", () => {
    expect(itemDaApi(ocorrencia({ reminderMinutesBefore: 10 })).lembrete).toBe(10);
    expect(itemDaApi(ocorrencia({ reminderMinutesBefore: 0 })).lembrete).toBe(0);
    expect(itemDaApi(ocorrencia()).lembrete).toBeNull();
  });

  it("dia inteiro e atividade sem hora não têm início", () => {
    const d = itemDaApi(ocorrencia({ startTime: null, endTime: null, durationMinutes: null, allDay: true }));
    expect(d).toMatchObject({ diaInteiro: true, inicio: undefined, fim: undefined });
  });
});

describe("hábito, dia e calendário", () => {
  it("níveis e números vêm do servidor, sem recalcular", () => {
    const h = habitoDaApi({ ...habito, today: { ...habito.today, points: 9, metGoal: false } });
    expect(h).toMatchObject({
      nome: "Inglês",
      mascote: { forma: "polvo", cor: "azul" },
      pontosHoje: 9,
      bateuMeta: false,
      ofensiva: { dias: 12, mantidaHoje: true, emRisco: false },
      semana: { diasComMeta: 1, diasAtivos: 7 },
    });
    expect(h.semana.estados.slice(0, 4)).toEqual(["metaBatida", "metaBatida", "ofensivaMantida", "futuro"]);
  });

  it("ícone e cor fora da lista (criados pela IA) caem no padrão", () => {
    expect(habitoDaApi({ ...habito, icon: "foguete", color: null }).mascote).toEqual({ forma: "polvo", cor: "roxo" });
  });

  it("GET /today + GET /streak viram o Dados de Hoje, com o resumo do servidor", () => {
    const hoje: TodayResponse = {
      date: "2026-12-02",
      timezone: "America/Sao_Paulo",
      now: "2026-12-02T17:10:00.000Z",
      items: [ocorrencia()],
      habits: [habito],
      summary: {
        progress: 0.75,
        activeHabits: 1,
        habitsKept: 1,
        habitsMetGoal: 0,
        restDay: false,
        streak: { days: 5, keptToday: false, atRisk: true },
        metGoalToday: false,
        yesterday: { date: "2026-12-01", pendingCheckIns: 1, missed: 2 },
      },
    };
    const d = dadosDaApi(hoje, calendario, 14 * 60 + 10);
    expect(d.hoje).toBe("2026-12-02");
    expect(d.geral).toMatchObject({
      ofensiva: { dias: 5, mantidaHoje: false, recorde: true, emRisco: true },
      resumo: { progresso: 0.75, ativos: 1, comOfensiva: 1, comMeta: 0, todosDeFolga: false },
    });
    expect(d.ontem).toEqual({ checkInsPendentes: 1, faltaram: 2 });
    expect(d.itens).toHaveLength(1);
  });

  it("calendário: contadores, recordes e o chip RECORDE do mês", () => {
    const c = calendarioDaApi(calendario);
    expect(c).toMatchObject({
      mes: "2026-12",
      diasComMeta: 1,
      diasMantidos: 1,
      recordeDoMes: true,
      recordes: { maiorOfensiva: 5, melhorSemana: null },
    });
    expect(c.dias[0]).toEqual({ data: "2026-12-01", estado: "metaBatida", pontos: undefined });
  });

  it("marcadores do mês: 'none' some, os outros viram o ponto do CalendarioMes", () => {
    expect(
      marcadoresDaApi([
        { date: "2026-12-01", marker: "missed" },
        { date: "2026-12-02", marker: "hasItems" },
        { date: "2026-12-03", marker: "none" },
        { date: "2026-11-30", marker: "done" },
      ]),
    ).toEqual({ "2026-12-01": "faltou", "2026-12-02": "temItens", "2026-11-30": "feito" });
  });
});
