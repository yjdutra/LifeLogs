import type {
  CreateHabitRequest,
  CreateItemRequest,
  DayState,
  Difficulty,
  Habit,
  ItemType,
  MonthMarker,
  Occurrence,
  OccurrenceStatus,
  Recurrence,
  Scope,
  StreakCalendarResponse,
  TodayResponse,
  UpdateItemRequest,
} from "@lifelogs/shared";

import type {
  CalendarioDeOfensiva,
  Dados,
  DataCivil,
  EstadoDoDia,
  FimDaSerie,
  FormaMascote,
  Habito,
  Item,
  MarcadorDoDia,
  RegraDeRecorrencia,
  StatusDoItem,
} from "@/dados/tipos";
import { type CorHabito, NOMES_CORES_HABITO, type NivelDificuldade } from "@/tema/tokens";

/**
 * Adaptadores entre o contrato da API (tipos Zod de `@lifelogs/shared`, fronteira em inglês)
 * e o formato das telas (`@/dados/tipos`). Só `import type` do shared: o bundle do app não
 * carrega o Zod. Nenhuma regra aqui; números e níveis vêm prontos do servidor.
 */

// ---------------------------------------------------------------- rotas

export const ROTAS_AUTH = {
  status: "/auth/status",
  signup: "/auth/signup",
  login: "/auth/login",
  refresh: "/auth/refresh",
  logout: "/auth/logout",
} as const;

/** `PASSWORD_MIN_LENGTH` do shared (um teste confere). Fica aqui para o bundle não levar o Zod. */
export const SENHA_MINIMA = 10;

const q = encodeURIComponent;

export const ROTAS = {
  hoje: "/today",
  ofensivaGeral: (mes: string) => `/streak?month=${q(mes)}`,
  agendaDia: (data: DataCivil) => `/agenda/day?date=${q(data)}`,
  agendaMes: (mes: string) => `/agenda/month?month=${q(mes)}`,
  itens: "/items",
  item: (id: string) => `/items/${q(id)}`,
  excluirItem: (id: string, escopo: Scope, dataOriginal?: DataCivil) =>
    `/items/${q(id)}?scope=${escopo}${dataOriginal ? `&occurrenceDate=${q(dataOriginal)}` : ""}`,
  converter: (id: string) => `/items/${q(id)}/convert`,
  vinculo: (id: string, habitoId: string) => `/items/${q(id)}/links/${q(habitoId)}`,
  registro: (id: string, dataOriginal: DataCivil) => `/items/${q(id)}/occurrences/${q(dataOriginal)}/record`,
  habitos: (status: "active" | "archived" | "all" = "active") => `/habits?status=${status}`,
  criarHabito: "/habits",
  habito: (id: string) => `/habits/${q(id)}`,
  arquivarHabito: (id: string) => `/habits/${q(id)}/archive`,
  calendarioHabito: (id: string, mes: string) => `/habits/${q(id)}/calendar?month=${q(mes)}`,
  avulsos: (habitoId: string) => `/habits/${q(habitoId)}/entries`,
  avulso: (habitoId: string, entryId: string) => `/habits/${q(habitoId)}/entries/${q(entryId)}`,
  aparelhos: "/devices",
  aparelho: (token: string) => `/devices/${q(token)}`,
  testeDePush: "/devices/test",
} as const;

/** `PUSH_CHANNEL_REMINDERS` do shared (um teste confere): o canal Android dos lembretes. */
export const CANAL_LEMBRETES = "lembretes";

// ---------------------------------------------------------------- pedidos do app

export type Escopo = Scope;

/** `PATCH /items/:id` como o formulário monta: `scope` só vai numa série. */
export type PedidoDeEdicao = Omit<UpdateItemRequest, "scope"> & { scope?: Scope };

/**
 * Uma edição do formulário. Na API são até três chamadas: `PATCH /items/:id`,
 * `POST /items/:id/convert` (se o tipo mudou) e `PUT`/`DELETE /items/:id/links/:habitId`
 * (diferença dos hábitos), feitas por `apiDeDados.editarItem`.
 */
export interface EdicaoDeItem {
  pedido: PedidoDeEdicao;
  /** Tipo novo, se mudou (conversão vale para a série toda). */
  converterPara?: ItemType;
  /** Hábitos do item depois da edição. */
  links: { habitId: string; difficulty: Difficulty }[];
}

/**
 * `POST /habits` e `PATCH /habits/:id` como o formulário manda. Sem `notifyStreakAtRisk`:
 * a API ainda não tem o campo (pendente no back).
 */
export type PedidoDeHabito = Required<Pick<CreateHabitRequest, "name" | "activeWeekdays" | "dailyGoal">> & {
  icon: FormaMascote;
  color: CorHabito;
};

/** `POST /items`, com o lembrete (`reminderMinutesBefore`, null = sem lembrete). */
export type PedidoDeItem = CreateItemRequest;

// ---------------------------------------------------------------- dificuldade e regra

const DIFICULDADE: Record<NivelDificuldade, Difficulty> = {
  facil: "easy",
  media: "medium",
  dificil: "hard",
};

export const dificuldadeParaApi = (n: NivelDificuldade): Difficulty => DIFICULDADE[n];
export const dificuldadeDaApi = (d: Difficulty): NivelDificuldade =>
  (Object.keys(DIFICULDADE) as NivelDificuldade[]).find((n) => DIFICULDADE[n] === d) ?? "facil";

type FimDaApi = Recurrence["end"];

export function fimParaApi(fim: FimDaSerie): FimDaApi {
  if (fim.tipo === "ate") return { type: "until", date: fim.data };
  if (fim.tipo === "vezes") return { type: "count", count: fim.vezes };
  return { type: "never" };
}

export function fimDaApi(fim: FimDaApi): FimDaSerie {
  if (fim.type === "until") return { tipo: "ate", data: fim.date };
  if (fim.type === "count") return { tipo: "vezes", vezes: fim.count };
  return { tipo: "nunca" };
}

export function regraParaApi(r: RegraDeRecorrencia): Recurrence {
  const end = fimParaApi(r.fim);
  switch (r.frequencia) {
    case "diaria":
      return { frequency: "daily", interval: r.intervalo, end };
    case "semanal":
      return { frequency: "weekly", interval: r.intervalo, weekdays: [...r.diasDaSemana], end };
    case "mensalDia":
      return { frequency: "monthlyDay", interval: r.intervalo, monthDay: r.diaDoMes, end };
    case "mensalSemana":
      return {
        frequency: "monthlyWeek",
        interval: r.intervalo,
        weekOfMonth: r.semanaDoMes,
        weekday: r.diaDaSemana,
        end,
      };
  }
}

export function regraDaApi(r: Recurrence): RegraDeRecorrencia {
  const fim = fimDaApi(r.end);
  switch (r.frequency) {
    case "daily":
      return { frequencia: "diaria", intervalo: r.interval, fim };
    case "weekly":
      return { frequencia: "semanal", intervalo: r.interval, diasDaSemana: [...r.weekdays], fim };
    case "monthlyDay":
      return { frequencia: "mensalDia", intervalo: r.interval, diaDoMes: r.monthDay, fim };
    case "monthlyWeek":
      return {
        frequencia: "mensalSemana",
        intervalo: r.interval,
        semanaDoMes: r.weekOfMonth,
        diaDaSemana: r.weekday,
        fim,
      };
  }
}

// ---------------------------------------------------------------- estados e status

const ESTADO: Record<DayState, EstadoDoDia> = {
  goalMet: "metaBatida",
  kept: "ofensivaMantida",
  pending: "pendente",
  missed: "nada",
  rest: "inativo",
  beforeStart: "antesDoInicio",
  future: "futuro",
};

export const estadoDaApi = (s: DayState): EstadoDoDia => ESTADO[s];

export function statusDaApi(s: OccurrenceStatus, tipo: ItemType): StatusDoItem {
  switch (s) {
    case "done":
      return "concluida";
    case "went":
      return "fui";
    case "missed":
      return tipo === "event" ? "naoFui" : "faltou";
    case "noRecord":
      return "semRegistro";
    case "pending":
      return "pendente";
  }
}

/** O registro que leva a ocorrência a `status`; `null` = apagar o registro (desfazer). */
export function registroParaApi(status: StatusDoItem): "done" | "went" | "missed" | null {
  if (status === "concluida") return "done";
  if (status === "fui") return "went";
  if (status === "naoFui") return "missed";
  return null;
}

const MARCADOR: Record<Exclude<MonthMarker, "none">, MarcadorDoDia> = {
  hasItems: "temItens",
  done: "feito",
  noRecord: "semRegistro",
  missed: "faltou",
};

export function marcadoresDaApi(dias: { date: DataCivil; marker: MonthMarker }[]): Record<DataCivil, MarcadorDoDia> {
  const r: Record<DataCivil, MarcadorDoDia> = {};
  for (const d of dias) if (d.marker !== "none") r[d.date] = MARCADOR[d.marker];
  return r;
}

// ---------------------------------------------------------------- hábito e ocorrência

const FORMAS: readonly FormaMascote[] = ["polvo", "flor", "fantasma", "gota", "triangulo", "quadrado"];

/** `icon`/`color` são texto livre na API (a IA pode criar hábitos): fora da lista, o padrão. */
export const formaDaApi = (icon: string | null): FormaMascote => FORMAS.find((f) => f === icon) ?? "polvo";
export const corDaApi = (color: string | null): CorHabito => NOMES_CORES_HABITO.find((c) => c === color) ?? "roxo";

export function habitoDaApi(h: Habit): Habito {
  return {
    id: h.id,
    nome: h.name,
    mascote: { forma: formaDaApi(h.icon), cor: corDaApi(h.color) },
    meta: h.dailyGoal,
    diasAtivos: [...h.activeWeekdays],
    folgaHoje: h.today.restDay,
    pontosHoje: h.today.points,
    bateuMeta: h.today.metGoal,
    ofensiva: {
      dias: h.streak.days,
      mantidaHoje: h.streak.keptToday,
      // A lista não diz se é recorde; a tela do hábito lê do calendário.
      recorde: false,
      emRisco: h.streak.atRisk,
    },
    semana: {
      estados: h.week.days.map((d) => estadoDaApi(d.state)),
      diasComMeta: h.week.daysWithGoal,
      diasAtivos: h.week.activeDays,
    },
  };
}

const minutosDe = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export function itemDaApi(o: Occurrence): Item {
  const inicio = o.startTime === null ? undefined : minutosDe(o.startTime);
  const fim =
    o.type === "event" && inicio !== undefined && o.durationMinutes !== null ? inicio + o.durationMinutes : undefined;
  return {
    id: o.itemId,
    chave: o.key,
    dataOriginal: o.originalDate,
    data: o.date,
    tipo: o.type === "event" ? "evento" : "atividade",
    titulo: o.title,
    descricao: o.description || undefined,
    regra: o.recurrence ? regraDaApi(o.recurrence) : null,
    inicio,
    fim,
    diaInteiro: o.allDay,
    status: statusDaApi(o.status, o.type),
    vinculos: o.links.map((l) => ({
      habitoId: l.habitId,
      dificuldade: dificuldadeDaApi(l.difficulty),
      pontos: l.points,
    })),
    serie: o.recurring,
    movida: o.moved,
    criadoPorIA: o.createdByAi,
    lembrete: o.reminderMinutesBefore ?? null,
  };
}

/** `recorde` da chama: a ofensiva atual é a maior já feita. */
function ehRecorde(c: StreakCalendarResponse): boolean {
  const maior = c.records.longestStreak?.days ?? 0;
  return c.currentStreak.days > 0 && c.currentStreak.days >= maior;
}

/** O dia de Hoje: `GET /today` + `GET /streak` do mês (semana e recorde gerais). */
export function dadosDaApi(hoje: TodayResponse, geral: StreakCalendarResponse, agoraMinutos: number): Dados {
  const s = hoje.summary;
  return {
    hoje: hoje.date,
    agoraMinutos,
    habitos: hoje.habits.map(habitoDaApi),
    geral: {
      ofensiva: {
        dias: s.streak.days,
        mantidaHoje: s.streak.keptToday,
        recorde: ehRecorde(geral),
        emRisco: s.streak.atRisk,
      },
      bateuMeta: s.metGoalToday,
      semana: {
        estados: geral.week.days.map((d) => estadoDaApi(d.state)),
        diasComMeta: geral.week.daysWithGoal,
        diasAtivos: geral.week.activeDays,
      },
      resumo: {
        progresso: s.progress,
        ativos: s.activeHabits,
        comOfensiva: s.habitsKept,
        comMeta: s.habitsMetGoal,
        todosDeFolga: s.restDay,
      },
    },
    itens: hoje.items.map(itemDaApi),
    ontem: { checkInsPendentes: s.yesterday.pendingCheckIns, faltaram: s.yesterday.missed },
  };
}

/** Calendário de ofensiva de um mês (hábito ou geral), para a TelaOfensiva. */
export function calendarioDaApi(c: StreakCalendarResponse): CalendarioDeOfensiva {
  const melhor = c.records.bestWeek;
  return {
    mes: c.month,
    hoje: c.today,
    dias: c.days.map((d) => ({ data: d.date, estado: estadoDaApi(d.state), pontos: d.points ?? undefined })),
    diasComMeta: c.counters.daysWithGoal,
    diasMantidos: c.counters.daysKept,
    recordeDoMes: c.counters.recordDaysWithGoal,
    ofensiva: {
      dias: c.currentStreak.days,
      mantidaHoje: c.currentStreak.keptToday,
      recorde: ehRecorde(c),
      emRisco: c.currentStreak.atRisk,
    },
    recordes: {
      maiorOfensiva: c.records.longestStreak?.days ?? 0,
      melhorSemana: melhor ? { diasComMeta: melhor.daysWithGoal, diasAtivos: melhor.activeDays } : null,
    },
  };
}
