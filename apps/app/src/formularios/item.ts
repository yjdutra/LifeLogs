import {
  dificuldadeParaApi,
  type EdicaoDeItem,
  type Escopo,
  type PedidoDeEdicao,
  type PedidoDeItem,
  regraParaApi,
} from "@/api/contrato";
import type { DataCivil, Item, RegraDeRecorrencia } from "@/dados/tipos";
import type { NivelDificuldade } from "@/tema/tokens";

import { erroDaRegra } from "./repeticao";

/**
 * Formulário do item (§3.10): estado, validação e o pedido para a API. Sem tela aqui,
 * para testar sem renderizar.
 */

export type TipoDoFormulario = "atividade" | "evento" | "avulso";

export interface VinculoNoFormulario {
  habitoId: string;
  dificuldade: NivelDificuldade;
}

export interface EstadoDoFormulario {
  tipo: TipoDoFormulario;
  titulo: string;
  data: DataCivil;
  /** Atividade: "HH:MM" ou "" (sem hora). */
  hora: string;
  /** Evento: início e fim "HH:MM", ou dia inteiro. */
  inicio: string;
  fim: string;
  diaInteiro: boolean;
  regra: RegraDeRecorrencia | null;
  vinculos: VinculoNoFormulario[];
  /** Avulso: um hábito, a dificuldade e a descrição de uma linha. */
  habitoAvulso: string | null;
  nivelAvulso: NivelDificuldade;
  descricao: string;
  /** "Avisar": minutos antes do início (0 = na hora); `null` = desligado. Só vale com hora. */
  lembrete: number | null;
}

export type CampoDoFormulario = "titulo" | "hora" | "inicio" | "fim" | "regra" | "habitoAvulso";
export type ErrosDoFormulario = Partial<Record<CampoDoFormulario, string>>;

export const TITULO_MAXIMO = 200;
export const DIFICULDADE_PADRAO: NivelDificuldade = "media";

/** "8", "830", "0830", "8:30", "08:30" → minutos desde 00:00; null se não for hora válida. */
export function paraMinutos(texto: string): number | null {
  const t = texto.trim();
  let h: number;
  let m: number;
  const comDoisPontos = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (comDoisPontos) {
    h = Number(comDoisPontos[1]);
    m = Number(comDoisPontos[2]);
  } else if (/^\d{1,2}$/.test(t)) {
    h = Number(t);
    m = 0;
  } else if (/^\d{3,4}$/.test(t)) {
    h = Number(t.slice(0, -2));
    m = Number(t.slice(-2));
  } else return null;
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

/** Máscara enquanto digita: só dígitos, com ":" depois da hora. "830" → "8:30", "0830" → "08:30". */
export function mascararHora(texto: string): string {
  const d = texto.replace(/\D/g, "").slice(0, 4);
  if (d.length <= 2) return d;
  return `${d.slice(0, d.length - 2)}:${d.slice(-2)}`;
}

/** 870 → "14:30". */
export function paraHora(minutos: number): string {
  const h = Math.floor(minutos / 60) % 24;
  return `${String(h).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;
}

/** Próxima hora cheia depois de `agora` (evento novo começa nela, com 1 h de duração). */
export function proximaHoraCheia(agoraMinutos: number): number {
  return Math.min(23 * 60, (Math.floor(agoraMinutos / 60) + 1) * 60);
}

export function estadoInicial(opcoes: {
  data: DataCivil;
  agoraMinutos: number;
  tipo?: TipoDoFormulario;
  habitoAvulso?: string | null;
}): EstadoDoFormulario {
  const inicio = proximaHoraCheia(opcoes.agoraMinutos);
  return {
    tipo: opcoes.tipo ?? "atividade",
    titulo: "",
    data: opcoes.data,
    hora: "",
    inicio: paraHora(inicio),
    fim: paraHora(Math.min(inicio + 60, 23 * 60 + 59)),
    diaInteiro: false,
    regra: null,
    vinculos: [],
    habitoAvulso: opcoes.habitoAvulso ?? null,
    nivelAvulso: "facil",
    descricao: "",
    lembrete: null,
  };
}

/** O formulário de edição de uma ocorrência já existente. */
export function estadoDoItem(item: Item, data: DataCivil, agoraMinutos: number): EstadoDoFormulario {
  const base = estadoInicial({ data, agoraMinutos, tipo: item.tipo });
  const evento = item.tipo === "evento";
  return {
    ...base,
    titulo: item.titulo,
    hora: !evento && item.inicio !== undefined ? paraHora(item.inicio) : "",
    inicio: evento && item.inicio !== undefined ? paraHora(item.inicio) : base.inicio,
    fim: evento && item.fim !== undefined ? paraHora(item.fim) : base.fim,
    diaInteiro: evento && (item.diaInteiro === true || item.inicio === undefined),
    regra: item.regra ?? null,
    vinculos: item.vinculos.map((v) => ({ habitoId: v.habitoId, dificuldade: v.dificuldade })),
    lembrete: item.lembrete ?? null,
  };
}

/** Há hora no item (o "Avisar" de §3.10 só aparece com hora). */
export function temHora(e: EstadoDoFormulario): boolean {
  if (e.tipo === "atividade") return e.hora.trim() !== "";
  if (e.tipo === "evento") return !e.diaInteiro;
  return false;
}

export function validar(e: EstadoDoFormulario): ErrosDoFormulario {
  const erros: ErrosDoFormulario = {};
  if (e.tipo === "avulso") {
    if (!e.habitoAvulso) erros.habitoAvulso = "Escolha o hábito";
    return erros;
  }
  const titulo = e.titulo.trim();
  if (!titulo) erros.titulo = "Dê um título";
  else if (titulo.length > TITULO_MAXIMO) erros.titulo = `Use até ${TITULO_MAXIMO} caracteres`;
  if (e.tipo === "atividade" && e.hora.trim() && paraMinutos(e.hora) === null) {
    erros.hora = "Hora inválida (ex.: 08:30)";
  }
  if (e.tipo === "evento" && !e.diaInteiro) {
    const ini = paraMinutos(e.inicio);
    const fim = paraMinutos(e.fim);
    if (ini === null) erros.inicio = "Hora inválida";
    if (fim === null) erros.fim = "Hora inválida";
    else if (ini !== null && fim <= ini) erros.fim = "O fim precisa ser depois do início";
  }
  const regra = erroDaRegra(e.regra, e.data);
  if (regra) erros.regra = regra;
  return erros;
}

/**
 * O pedido de criação (`POST /items`), com o estado já validado. O lembrete só vai com hora:
 * sem hora (atividade sem hora, evento de dia inteiro) é sempre `null`, mesmo com o
 * "Avisar" ligado antes de tirar a hora (a API recusaria).
 */
export function pedidoDeCriacao(e: EstadoDoFormulario): PedidoDeItem {
  const evento = e.tipo === "evento";
  const inicioEvento = evento && !e.diaInteiro ? paraMinutos(e.inicio) : null;
  const fimEvento = evento && !e.diaInteiro ? paraMinutos(e.fim) : null;
  const inicio = evento ? inicioEvento : e.hora.trim() ? paraMinutos(e.hora) : null;
  return {
    type: evento ? "event" : "activity",
    title: e.titulo.trim(),
    description: "",
    date: e.data,
    startTime: inicio === null ? null : paraHora(inicio),
    durationMinutes: inicioEvento !== null && fimEvento !== null ? fimEvento - inicioEvento : null,
    durationDays: 1,
    recurrence: e.regra ? regraParaApi(e.regra) : null,
    links: e.vinculos.map((v) => ({ habitId: v.habitoId, difficulty: dificuldadeParaApi(v.dificuldade) })),
    cardId: null,
    reminderMinutesBefore: temHora(e) ? e.lembrete : null,
  };
}

export type { Escopo } from "@/api/contrato";

const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * A edição (`PATCH /items/:id` + conversão + hábitos). Vão só os campos que mudaram em
 * relação a como o formulário abriu: na série, mexer no horário divide a série "de hoje em
 * diante", então nada que não mudou é reenviado. Numa série leva a ocorrência
 * (`occurrenceDate` = a data ORIGINAL dela, da regra) e o escopo; a regra nunca vai em
 * "só esta". `date` vai quando a ocorrência sai do dia em que estava (`original.data`).
 */
export function pedidoDeEdicao(
  e: EstadoDoFormulario,
  inicial: EstadoDoFormulario,
  original: { data: DataCivil; dataOriginal: DataCivil; serie: boolean },
  escopo?: Escopo,
): EdicaoDeItem {
  const novo = pedidoDeCriacao(e);
  const antes = pedidoDeCriacao(inicial);
  const pedido: PedidoDeEdicao = {};
  if (novo.title !== antes.title) pedido.title = novo.title;
  if (novo.date !== original.data) pedido.date = novo.date;
  if (novo.startTime !== antes.startTime) pedido.startTime = novo.startTime;
  if (novo.durationMinutes !== antes.durationMinutes) pedido.durationMinutes = novo.durationMinutes;
  if (novo.reminderMinutesBefore !== antes.reminderMinutesBefore) {
    pedido.reminderMinutesBefore = novo.reminderMinutesBefore;
  }
  if (!igual(novo.recurrence, antes.recurrence) && escopo !== "this") pedido.recurrence = novo.recurrence;
  if (original.serie) {
    pedido.occurrenceDate = original.dataOriginal;
    pedido.scope = escopo ?? "this";
  }
  return {
    pedido,
    links: novo.links,
    ...(novo.type !== antes.type ? { converterPara: novo.type } : null),
  };
}
