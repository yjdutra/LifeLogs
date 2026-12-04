import { regraViolada } from "../../lib/erros.js";
import { ehDataCivil, MINUTOS_NO_DIA } from "../datas/index.js";
import { primeiraDataDaSerie, problemasDaRegra } from "./recorrencia.js";
import type { Horario, ItemDeAgenda, TipoDeItem } from "./tipos.js";

/** Duração de um evento com hora quando ninguém disse (criação ou conversão). */
export const DURACAO_PADRAO_MINUTOS = 60;
/** Evento único com hora pode durar até 31 dias; o de série, até 24 h. */
const MAX_DURACAO_UNICO = 31 * MINUTOS_NO_DIA;
const MAX_DIAS_UNICO = 366;
const MAX_TITULO = 200;
/** Lembrete: de 0 (na hora) a um dia antes. */
export const MAX_LEMBRETE_MINUTOS = MINUTOS_NO_DIA;

/**
 * O lembrete cabe neste horário? Só item (ou ocorrência) com hora tem lembrete, de 0 a
 * 1440 minutos antes. Devolve o problema, ou null.
 */
export function problemaDoLembrete(minutos: number | null, horaInicio: number | null): string | null {
  if (minutos === null) return null;
  if (!Number.isInteger(minutos) || minutos < 0 || minutos > MAX_LEMBRETE_MINUTOS) {
    return `O lembrete vai de 0 a ${MAX_LEMBRETE_MINUTOS} minutos antes.`;
  }
  if (horaInicio === null) return "Lembrete só vale para item com hora. Defina a hora ou tire o lembrete.";
  return null;
}

/**
 * Ajusta o horário à forma do tipo, sem inventar nada além do padrão de duração:
 * atividade não tem duração; evento sem hora é de dia inteiro; evento com hora e
 * sem duração ganha a padrão.
 */
export function normalizarHorario<H extends Horario>(tipo: TipoDeItem, h: H): H {
  if (tipo === "atividade") return { ...h, duracaoMinutos: null, duracaoDias: 1 };
  if (h.horaInicio === null) return { ...h, duracaoMinutos: null };
  return { ...h, duracaoMinutos: h.duracaoMinutos ?? DURACAO_PADRAO_MINUTOS, duracaoDias: 1 };
}

const ehHora = (m: number | null) =>
  m === null || (Number.isInteger(m) && m >= 0 && m < MINUTOS_NO_DIA);

/** Problemas do item; vazio = válido. Não normaliza nada (ver `prepararItem`). */
export function problemasDoItem(item: Omit<ItemDeAgenda, "id">): string[] {
  const problemas: string[] = [];
  const serie = item.recorrencia !== null;

  if (item.titulo.trim().length === 0) problemas.push("O título é obrigatório.");
  if (item.titulo.length > MAX_TITULO) problemas.push(`O título tem até ${MAX_TITULO} caracteres.`);
  if (!ehDataCivil(item.data)) problemas.push("A data é inválida.");
  if (!ehHora(item.horaInicio)) problemas.push("A hora vai de 00:00 a 23:59.");
  const lembrete = problemaDoLembrete(item.lembreteMinutosAntes, item.horaInicio);
  if (lembrete) problemas.push(lembrete);

  if (item.tipo === "atividade") {
    if (item.duracaoMinutos !== null) problemas.push("Atividade não tem duração.");
    if (item.duracaoDias !== 1) problemas.push("Atividade ocupa um dia só.");
  } else if (item.horaInicio !== null) {
    const max = serie ? MINUTOS_NO_DIA : MAX_DURACAO_UNICO;
    const d = item.duracaoMinutos;
    if (d === null || !Number.isInteger(d) || d < 1 || d > max) {
      problemas.push(
        serie
          ? "Evento que se repete dura de 1 minuto a 24 horas."
          : "Evento dura de 1 minuto a 31 dias.",
      );
    }
    if (item.duracaoDias !== 1) problemas.push("Evento com hora usa duração em minutos.");
  } else {
    if (item.duracaoMinutos !== null) problemas.push("Evento de dia inteiro não tem duração em minutos.");
    const max = serie ? 1 : MAX_DIAS_UNICO;
    if (!Number.isInteger(item.duracaoDias) || item.duracaoDias < 1 || item.duracaoDias > max) {
      problemas.push(
        serie
          ? "Evento de dia inteiro que se repete ocupa um dia só."
          : `Evento de dia inteiro ocupa de 1 a ${MAX_DIAS_UNICO} dias.`,
      );
    }
  }

  if (item.recorrencia) {
    const daRegra = problemasDaRegra(item.recorrencia);
    problemas.push(...daRegra);
    if (daRegra.length === 0 && ehDataCivil(item.data)) {
      if (item.recorrencia.fim.tipo === "ate" && item.recorrencia.fim.data < item.data) {
        problemas.push("A repetição termina antes de começar.");
      } else if (primeiraDataDaSerie(item.data, item.recorrencia) === null) {
        problemas.push("A repetição não gera nenhuma data.");
      }
    }
  }
  return problemas;
}

/**
 * Normaliza e valida um item antes de gravar: horário na forma do tipo e, numa série,
 * `data` movida para a primeira data que a regra gera ("toda terça, a partir de hoje,
 * quarta" começa na terça que vem). Lança 422 com os problemas.
 */
export function prepararItem<I extends Omit<ItemDeAgenda, "id">>(item: I): I {
  let pronto = normalizarHorario(item.tipo, item);
  if (pronto.recorrencia && ehDataCivil(pronto.data) && problemasDaRegra(pronto.recorrencia).length === 0) {
    const primeira = primeiraDataDaSerie(pronto.data, pronto.recorrencia);
    if (primeira) pronto = { ...pronto, data: primeira };
  }
  const problemas = problemasDoItem(pronto);
  if (problemas.length > 0) throw regraViolada(problemas.join(" "));
  return pronto;
}
