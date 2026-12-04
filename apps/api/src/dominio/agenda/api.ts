import type {
  Item,
  ItemLink,
  ItemType,
  Occurrence,
  OccurrenceStatus,
  Recurrence,
  Scope,
} from "@lifelogs/shared";
import type { DataCivil, DiaDaSemana } from "../datas/index.js";
import { formatarHora } from "../datas/index.js";
import { DIFICULDADE_PARA_API } from "../habitos/repositorio.js";
import { PONTOS_POR_DIFICULDADE, type Dificuldade } from "../habitos/pontuacao.js";
import { type ColunasDaRecorrencia, regraDasColunas } from "./colunas.js";
import type { Escopo } from "./escopo.js";
import { type StatusDaOcorrencia, statusDaOcorrencia } from "./status.js";
import type {
  Excecao,
  ItemDeAgenda,
  Ocorrencia,
  RegraDeRecorrencia,
  ResultadoDaOcorrencia,
  TipoDeItem,
} from "./tipos.js";

/**
 * Tradução entre a fronteira da API (inglês, `@lifelogs/shared`) e o domínio da agenda
 * (português). Sem regra aqui: só forma. REST e MCP usam as mesmas traduções por meio
 * das funções da camada de banco.
 */

export const TIPO_DA_API: Record<ItemType, TipoDeItem> = { event: "evento", activity: "atividade" };
export const TIPO_PARA_API: Record<TipoDeItem, ItemType> = { evento: "event", atividade: "activity" };

export const ESCOPO_DA_API: Record<Scope, Escopo> = {
  this: "esta",
  following: "seguintes",
  all: "todas",
};

/** done → concluída · went → fui · missed → não fui (evento). */
export const RESULTADO_DA_API: Record<"done" | "went" | "missed", ResultadoDaOcorrencia> = {
  done: "concluida",
  went: "fui",
  missed: "naoFui",
};

const STATUS_PARA_API: Record<StatusDaOcorrencia, OccurrenceStatus> = {
  pendente: "pending",
  concluida: "done",
  faltou: "missed",
  fui: "went",
  naoFui: "missed",
  semRegistro: "noRecord",
};

/** `HH:MM` → minutos desde 00:00. */
export function minutosDaHora(hora: string): number {
  const [h, m] = hora.split(":").map(Number) as [number, number];
  return h * 60 + m;
}

export const horaOuNulo = (minutos: number | null): string | null =>
  minutos === null ? null : formatarHora(minutos);

export function regraDaApi(r: Recurrence): RegraDeRecorrencia {
  const fim =
    r.end.type === "never"
      ? ({ tipo: "nunca" } as const)
      : r.end.type === "until"
        ? ({ tipo: "ate", data: r.end.date } as const)
        : ({ tipo: "vezes", vezes: r.end.count } as const);
  switch (r.frequency) {
    case "daily":
      return { frequencia: "diaria", intervalo: r.interval, fim };
    case "weekly":
      return { frequencia: "semanal", intervalo: r.interval, diasDaSemana: r.weekdays as DiaDaSemana[], fim };
    case "monthlyDay":
      return { frequencia: "mensalDia", intervalo: r.interval, diaDoMes: r.monthDay, fim };
    case "monthlyWeek":
      return {
        frequencia: "mensalSemana",
        intervalo: r.interval,
        semanaDoMes: r.weekOfMonth,
        diaDaSemana: r.weekday as DiaDaSemana,
        fim,
      };
  }
}

export function regraParaApi(r: RegraDeRecorrencia | null): Recurrence | null {
  if (!r) return null;
  const end =
    r.fim.tipo === "nunca"
      ? ({ type: "never" } as const)
      : r.fim.tipo === "ate"
        ? ({ type: "until", date: r.fim.data } as const)
        : ({ type: "count", count: r.fim.vezes } as const);
  switch (r.frequencia) {
    case "diaria":
      return { frequency: "daily", interval: r.intervalo, end };
    case "semanal":
      return {
        frequency: "weekly",
        interval: r.intervalo,
        weekdays: [...new Set(r.diasDaSemana)].sort((a, b) => a - b),
        end,
      };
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

/* --------------------------------------------------------- linhas do banco */

/** O que a camada de banco lê de um item (com exceções e vínculos). */
export interface LinhaDoItem extends ColunasDaRecorrenciaDoBanco {
  id: string;
  tipo: TipoDeItem;
  titulo: string;
  descricao: string;
  data: Date;
  horaInicio: number | null;
  duracaoMinutos: number | null;
  duracaoDias: number;
  lembreteMinutosAntes: number | null;
  cardId: string | null;
  criadoPorIa: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
  excecoes: LinhaDaExcecao[];
  vinculos: {
    habitoId: string;
    dificuldade: Dificuldade;
    habito: { id: string; nome: string; icone: string | null; cor: string | null; arquivadoEm: Date | null };
  }[];
}

interface ColunasDaRecorrenciaDoBanco {
  frequencia: ColunasDaRecorrencia["frequencia"];
  intervalo: number;
  diasDaSemana: number[];
  diaDoMes: number | null;
  semanaDoMes: number | null;
  diaDaSemanaDoMes: number | null;
  repetirAte: Date | null;
  repetirVezes: number | null;
}

export interface LinhaDaExcecao {
  dataOriginal: Date;
  cancelada: boolean;
  novaData: Date | null;
  novaHoraInicio: number | null;
  novaDuracaoMinutos: number | null;
  titulo: string | null;
  descricao: string | null;
  lembreteProprio: boolean;
  lembreteMinutosAntes: number | null;
}

const dia = (d: Date): DataCivil => d.toISOString().slice(0, 10);

export function itemDoBanco(l: LinhaDoItem): ItemDeAgenda {
  return {
    id: l.id,
    tipo: l.tipo,
    titulo: l.titulo,
    descricao: l.descricao,
    data: dia(l.data),
    horaInicio: l.horaInicio,
    duracaoMinutos: l.duracaoMinutos,
    duracaoDias: l.duracaoDias,
    recorrencia: regraDasColunas({
      frequencia: l.frequencia,
      intervalo: l.intervalo,
      diasDaSemana: l.diasDaSemana,
      diaDoMes: l.diaDoMes,
      semanaDoMes: l.semanaDoMes,
      diaDaSemanaDoMes: l.diaDaSemanaDoMes,
      repetirAte: l.repetirAte ? dia(l.repetirAte) : null,
      repetirVezes: l.repetirVezes,
    }),
    lembreteMinutosAntes: l.lembreteMinutosAntes,
  };
}

export function excecaoDoBanco(e: LinhaDaExcecao): Excecao {
  return {
    dataOriginal: dia(e.dataOriginal),
    cancelada: e.cancelada,
    movida: e.novaData
      ? { data: dia(e.novaData), horaInicio: e.novaHoraInicio, duracaoMinutos: e.novaDuracaoMinutos }
      : null,
    titulo: e.titulo,
    descricao: e.descricao,
    lembrete: e.lembreteProprio ? { minutos: e.lembreteMinutosAntes } : null,
  };
}

export function vinculosParaApi(l: Pick<LinhaDoItem, "vinculos">): ItemLink[] {
  return l.vinculos.map((v) => ({
    habitId: v.habitoId,
    habitName: v.habito.nome,
    icon: v.habito.icone,
    color: v.habito.cor,
    difficulty: DIFICULDADE_PARA_API[v.dificuldade],
    points: PONTOS_POR_DIFICULDADE[v.dificuldade],
    habitArchived: v.habito.arquivadoEm !== null,
  }));
}

export function itemParaApi(l: LinhaDoItem): Item {
  const item = itemDoBanco(l);
  return {
    id: l.id,
    type: TIPO_PARA_API[l.tipo],
    title: l.titulo,
    description: l.descricao,
    date: item.data,
    startTime: horaOuNulo(l.horaInicio),
    durationMinutes: l.duracaoMinutos,
    durationDays: l.duracaoDias,
    recurrence: regraParaApi(item.recorrencia),
    reminderMinutesBefore: l.lembreteMinutosAntes,
    links: vinculosParaApi(l),
    cardId: l.cardId,
    createdByAi: l.criadoPorIa,
    createdAt: l.criadoEm.toISOString(),
    updatedAt: l.atualizadoEm.toISOString(),
  };
}

export interface RegistroLido {
  resultado: ResultadoDaOcorrencia;
  registradoEm: Date;
  registradoPorIa: boolean;
}

export function ocorrenciaParaApi(
  o: Ocorrencia,
  linha: LinhaDoItem,
  registro: RegistroLido | null,
  hoje: DataCivil,
): Occurrence {
  const fimEmMinutos =
    o.horaInicio !== null && o.duracaoMinutos !== null ? o.horaInicio + o.duracaoMinutos : null;
  return {
    key: `${o.itemId}:${o.dataOriginal}`,
    itemId: o.itemId,
    originalDate: o.dataOriginal,
    date: o.data,
    lastDay: o.ultimoDia,
    type: TIPO_PARA_API[o.tipo],
    title: o.titulo,
    description: o.descricao,
    startTime: horaOuNulo(o.horaInicio),
    endTime: horaOuNulo(fimEmMinutos),
    durationMinutes: o.duracaoMinutos,
    durationDays: o.duracaoDias,
    allDay: o.diaInteiro,
    startsAt: o.inicio.toISOString(),
    endsAt: o.fim.toISOString(),
    status: STATUS_PARA_API[statusDaOcorrencia(o, registro, hoje)],
    recorded: registro !== null,
    recordedAt: registro?.registradoEm.toISOString() ?? null,
    recordedByAi: registro?.registradoPorIa ?? false,
    links: vinculosParaApi(linha),
    recurring: o.recorrente,
    recurrence: regraParaApi(itemDoBanco(linha).recorrencia),
    reminderMinutesBefore: o.lembreteMinutosAntes,
    moved: o.movida,
    createdByAi: linha.criadoPorIa,
    cardId: linha.cardId,
  };
}
