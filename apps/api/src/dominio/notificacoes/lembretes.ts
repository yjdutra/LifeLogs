import { expandirOcorrencias } from "../agenda/ocorrencias.js";
import type { Excecao, ItemDeAgenda } from "../agenda/tipos.js";
import {
  type DataCivil,
  dataLocal,
  formatarHora,
  MINUTOS_NO_DIA,
  minutosLocais,
  somarDias,
} from "../datas/index.js";

/**
 * Lembretes por item (decisão 2026-12-04): regra pura de "quais lembretes vencem entre
 * A e B". Sobre as ocorrências calculadas (`expandirOcorrencias`): séries, exceções
 * movidas (avisa na hora nova) e canceladas (não avisa), fuso e horário de verão (a hora
 * de parede vira instante no fuso da conta). Ocorrência sem hora não tem lembrete;
 * ocorrência já registrada (concluída, fui, não fui) não avisa.
 */

/** O relógio tolera até isto de atraso; lembrete mais velho que isso não sai. */
export const ATRASO_MAXIMO_MS = 10 * 60_000;

export interface ItemComLembrete {
  item: ItemDeAgenda;
  excecoes: readonly Excecao[];
  /** `dataOriginal` das ocorrências já registradas. */
  registradas: ReadonlySet<DataCivil>;
}

export interface LembreteDevido {
  itemId: string;
  dataOriginal: DataCivil;
  /** Onde a ocorrência cai (≠ `dataOriginal` se movida). */
  data: DataCivil;
  titulo: string;
  inicio: Date;
  /** `inicio − minutosAntes`. */
  disparo: Date;
  minutosAntes: number;
}

/** O item (ou alguma ocorrência dele) tem lembrete? Evita expandir quem não tem. */
export function temLembrete(item: ItemDeAgenda, excecoes: readonly Excecao[]): boolean {
  return item.lembreteMinutosAntes !== null || excecoes.some((e) => e.lembrete?.minutos != null);
}

/**
 * Os dias locais que cobrem todo início em `(de, ate + 1 dia]` (lembrete de até 1440
 * min antes), com um dia de folga de cada lado para fuso e virada de horário.
 */
export function diasDaJanela(de: Date, ate: Date, fuso: string): { de: DataCivil; ate: DataCivil } {
  const fim = new Date(ate.getTime() + MINUTOS_NO_DIA * 60_000);
  return { de: somarDias(dataLocal(de, fuso), -1), ate: somarDias(dataLocal(fim, fuso), 1) };
}

/**
 * Os lembretes cujo disparo cai em `(de, ate]` (aberto no início: janelas seguidas
 * nunca repetem o mesmo disparo), em ordem de disparo.
 */
export function lembretesQueVencem(
  itens: readonly ItemComLembrete[],
  fuso: string,
  de: Date,
  ate: Date,
): LembreteDevido[] {
  if (ate.getTime() <= de.getTime()) return [];
  const dias = diasDaJanela(de, ate, fuso);
  const devidos: LembreteDevido[] = [];
  for (const { item, excecoes, registradas } of itens) {
    if (!temLembrete(item, excecoes)) continue;
    for (const o of expandirOcorrencias(item, excecoes, dias.de, dias.ate, fuso)) {
      const minutos = o.lembreteMinutosAntes;
      if (minutos === null || registradas.has(o.dataOriginal)) continue;
      const disparo = o.inicio.getTime() - minutos * 60_000;
      if (disparo <= de.getTime() || disparo > ate.getTime()) continue;
      devidos.push({
        itemId: o.itemId,
        dataOriginal: o.dataOriginal,
        data: o.data,
        titulo: o.titulo,
        inicio: o.inicio,
        disparo: new Date(disparo),
        minutosAntes: minutos,
      });
    }
  }
  return devidos.sort(
    (a, b) =>
      a.disparo.getTime() - b.disparo.getTime() ||
      a.itemId.localeCompare(b.itemId) ||
      a.dataOriginal.localeCompare(b.dataOriginal),
  );
}

/**
 * A janela de uma volta do relógio: desde a volta anterior, nunca mais de
 * `ATRASO_MAXIMO_MS` para trás (na primeira volta, depois de um deploy, recupera até isso).
 */
export function janelaDaVolta(ultimaVolta: Date | null, agora: Date): { de: Date; ate: Date } {
  const limite = agora.getTime() - ATRASO_MAXIMO_MS;
  const de = ultimaVolta === null ? limite : Math.max(ultimaVolta.getTime(), limite);
  return { de: new Date(de), ate: agora };
}

/** Link que abre a ocorrência no app. */
export const urlDoItem = (itemId: string, dataOriginal: DataCivil) =>
  `lifelogs://item/${itemId}?data=${dataOriginal}`;

/**
 * Título e corpo do push: "Começa em N min · HH:MM" ou "Agora · HH:MM". N é o lembrete
 * pedido, ou o que falta de fato se a volta atrasou. HH:MM é a hora local real do início
 * (02:30 no buraco do horário de verão aparece como 03:30).
 */
export function textoDoLembrete(l: LembreteDevido, agora: Date, fuso: string): { titulo: string; corpo: string } {
  const hora = formatarHora(minutosLocais(l.inicio, fuso));
  const faltam = Math.ceil((l.inicio.getTime() - agora.getTime()) / 60_000);
  const n = Math.min(l.minutosAntes, faltam);
  return { titulo: l.titulo, corpo: n <= 0 ? `Agora · ${hora}` : `Começa em ${n} min · ${hora}` };
}
