import type { DataCivil, DiaDaSemana } from "../datas/index.js";

/**
 * Tipos do domínio da agenda, independentes do Prisma: as regras puras recebem e
 * devolvem estes objetos, e a camada de banco converte das linhas (ver `colunas.ts`).
 */

export type TipoDeItem = "evento" | "atividade";

/** Fim da série. "vezes" conta as datas da regra, inclusive as canceladas (RFC 5545). */
export type FimDaSerie =
  | { tipo: "nunca" }
  | { tipo: "ate"; data: DataCivil }
  | { tipo: "vezes"; vezes: number };

/** "Última" semana do mês = -1. */
export type SemanaDoMes = 1 | 2 | 3 | 4 | 5 | -1;

export type RegraDeRecorrencia =
  | { frequencia: "diaria"; intervalo: number; fim: FimDaSerie }
  | {
      frequencia: "semanal";
      intervalo: number;
      /** Não vazio. "Dias da semana" (seg/qua/sex) é semanal com vários dias. */
      diasDaSemana: DiaDaSemana[];
      fim: FimDaSerie;
    }
  | { frequencia: "mensalDia"; intervalo: number; diaDoMes: number; fim: FimDaSerie }
  | {
      frequencia: "mensalSemana";
      intervalo: number;
      semanaDoMes: SemanaDoMes;
      diaDaSemana: DiaDaSemana;
      fim: FimDaSerie;
    };

/**
 * O horário de um item ou ocorrência, em hora de parede do usuário.
 * - evento com hora: `horaInicio` + `duracaoMinutos`;
 * - evento de dia inteiro: `horaInicio` nulo, `duracaoDias` ≥ 1;
 * - atividade: `horaInicio` opcional, sem duração.
 */
export interface Horario {
  data: DataCivil;
  horaInicio: number | null;
  duracaoMinutos: number | null;
  duracaoDias: number;
}

export interface ItemDeAgenda extends Horario {
  id: string;
  tipo: TipoDeItem;
  titulo: string;
  descricao: string;
  /** Nulo: item único. */
  recorrencia: RegraDeRecorrencia | null;
  /** Lembrete N minutos antes do início (0 = na hora). Nulo: sem. Só com hora. */
  lembreteMinutosAntes: number | null;
}

/** Lembrete só de uma ocorrência: `minutos` nulo = esta ocorrência não avisa. */
export interface LembreteProprio {
  minutos: number | null;
}

/** Ocorrência de série fora da regra. `dataOriginal` é a identidade e nunca muda. */
export interface Excecao {
  dataOriginal: DataCivil;
  cancelada: boolean;
  /** Movida: o horário inteiro desta ocorrência (hora nula = dia inteiro / sem hora). */
  movida: { data: DataCivil; horaInicio: number | null; duracaoMinutos: number | null } | null;
  titulo: string | null;
  descricao: string | null;
  /** Lembrete só desta ocorrência ("só esta"). Nulo = o da série. */
  lembrete: LembreteProprio | null;
}

export type ResultadoDaOcorrencia = "concluida" | "fui" | "naoFui";

export interface RegistroDeOcorrencia {
  dataOcorrencia: DataCivil;
  resultado: ResultadoDaOcorrencia;
}

/** Uma ocorrência expandida, pronta para a agenda do dia. */
export interface Ocorrencia {
  itemId: string;
  tipo: TipoDeItem;
  /** Identidade da ocorrência (com `itemId`). Item único: a própria data. */
  dataOriginal: DataCivil;
  /** Onde ela cai de fato (diferente de `dataOriginal` se foi movida). */
  data: DataCivil;
  horaInicio: number | null;
  duracaoMinutos: number | null;
  duracaoDias: number;
  /** Evento sem hora. Atividade sem hora também ocupa o dia (sem ser "dia inteiro"). */
  diaInteiro: boolean;
  /** Instante de início (00:00 local quando não tem hora). */
  inicio: Date;
  /** Instante de fim, exclusivo. Atividade com hora: igual ao início. */
  fim: Date;
  /** Último dia local que a ocorrência toca. */
  ultimoDia: DataCivil;
  titulo: string;
  descricao: string;
  recorrente: boolean;
  movida: boolean;
  /** Lembrete desta ocorrência (o próprio ou o da série); nulo sem hora ou sem lembrete. */
  lembreteMinutosAntes: number | null;
}
