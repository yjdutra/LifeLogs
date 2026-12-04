import {
  type DataCivil,
  instanteLocal,
  MINUTOS_NO_DIA,
  minutosLocais,
  somarDias,
} from "../datas/index.js";
import { DURACAO_PADRAO_MINUTOS } from "./item.js";
import { datasDaSerie, ehDataDaSerie, ultimaDataDaSerie } from "./recorrencia.js";
import type { Excecao, Horario, ItemDeAgenda, Ocorrencia } from "./tipos.js";

/** Quantos dias locais o horário toca (evento das 23:00 às 01:00 toca dois). */
export function diasOcupados(tipo: ItemDeAgenda["tipo"], h: Horario): number {
  if (tipo === "atividade") return 1;
  if (h.horaInicio === null) return h.duracaoDias;
  const fim = h.horaInicio + (h.duracaoMinutos ?? DURACAO_PADRAO_MINUTOS);
  return Math.floor((fim - 1) / MINUTOS_NO_DIA) + 1;
}

function montar(
  item: ItemDeAgenda,
  dataOriginal: DataCivil,
  horario: Horario,
  excecao: Excecao | undefined,
  fuso: string,
): Ocorrencia {
  const { data, horaInicio } = horario;
  const evento = item.tipo === "evento";
  const duracaoMinutos = evento && horaInicio !== null
    ? (horario.duracaoMinutos ?? DURACAO_PADRAO_MINUTOS)
    : null;
  const duracaoDias = evento && horaInicio === null ? horario.duracaoDias : 1;
  const inicio = instanteLocal(data, horaInicio ?? 0, fuso);

  let fim: Date;
  if (horaInicio === null) fim = instanteLocal(somarDias(data, duracaoDias), 0, fuso);
  else if (duracaoMinutos === null) fim = inicio;
  else {
    // Pela hora de parede: 8:00 às 9:00 continua 8:00 às 9:00 no dia da virada do horário.
    fim = instanteLocal(data, horaInicio + duracaoMinutos, fuso);
    // Início no buraco do pulo (02:30 → 03:30): o fim de parede encolheria o evento,
    // até a zero. Aí vale a duração.
    const comDuracao = inicio.getTime() + duracaoMinutos * 60_000;
    if (minutosLocais(inicio, fuso) !== horaInicio && fim.getTime() < comDuracao) {
      fim = new Date(comDuracao);
    }
  }

  const ocupados = diasOcupados(item.tipo, { data, horaInicio, duracaoMinutos, duracaoDias });
  return {
    itemId: item.id,
    tipo: item.tipo,
    dataOriginal,
    data,
    horaInicio,
    duracaoMinutos,
    duracaoDias,
    diaInteiro: evento && horaInicio === null,
    inicio,
    fim,
    ultimoDia: somarDias(data, ocupados - 1),
    titulo: excecao?.titulo ?? item.titulo,
    descricao: excecao?.descricao ?? item.descricao,
    recorrente: item.recorrencia !== null,
    movida: excecao?.movida != null,
    lembreteMinutosAntes:
      horaInicio === null ? null : excecao?.lembrete ? excecao.lembrete.minutos : item.lembreteMinutosAntes,
  };
}

/** O horário da ocorrência `dataOriginal` da série, aplicada a exceção (se movida). */
export function horarioDaOcorrencia(
  item: ItemDeAgenda,
  dataOriginal: DataCivil,
  excecao: Excecao | undefined,
): Horario {
  if (excecao?.movida) {
    const { data, horaInicio, duracaoMinutos } = excecao.movida;
    return { data, horaInicio, duracaoMinutos, duracaoDias: 1 };
  }
  return {
    data: dataOriginal,
    horaInicio: item.horaInicio,
    duracaoMinutos: item.duracaoMinutos,
    duracaoDias: item.duracaoDias,
  };
}

const tocaJanela = (o: Ocorrencia, de: DataCivil, ate: DataCivil) =>
  o.data <= ate && o.ultimoDia >= de;

/** A chave `dataOriginal` é uma ocorrência que existe (da regra e não cancelada)? */
export function ocorrenciaExiste(
  item: ItemDeAgenda,
  excecoes: readonly Excecao[],
  dataOriginal: DataCivil,
): boolean {
  if (!item.recorrencia) return dataOriginal === item.data;
  if (!ehDataDaSerie(item.data, item.recorrencia, dataOriginal)) return false;
  return !excecoes.some((e) => e.dataOriginal === dataOriginal && e.cancelada);
}

/** O dia em que a ocorrência cai de fato, ou null se ela não existe. */
export function dataEfetiva(
  item: ItemDeAgenda,
  excecoes: readonly Excecao[],
  dataOriginal: DataCivil,
): DataCivil | null {
  if (!ocorrenciaExiste(item, excecoes, dataOriginal)) return null;
  if (!item.recorrencia) return item.data;
  return excecoes.find((e) => e.dataOriginal === dataOriginal)?.movida?.data ?? dataOriginal;
}

/**
 * As ocorrências do item que tocam os dias `[de, ate]` (inclusive), no fuso do
 * usuário. A série é expandida pela hora de parede: cada ocorrência é o dia da regra
 * mais a hora local do item, convertida no fuso de agora. Exceções canceladas somem;
 * movidas aparecem onde foram parar (mesmo que a data original esteja fora da janela);
 * exceção cuja data original não é mais da regra é ignorada.
 */
export function expandirOcorrencias(
  item: ItemDeAgenda,
  excecoes: readonly Excecao[],
  de: DataCivil,
  ate: DataCivil,
  fuso: string,
): Ocorrencia[] {
  if (ate < de) return [];
  if (!item.recorrencia) {
    const unica = montar(item, item.data, item, undefined, fuso);
    return tocaJanela(unica, de, ate) ? [unica] : [];
  }

  const porData = new Map(excecoes.map((e) => [e.dataOriginal, e]));
  const recuo = diasOcupados(item.tipo, item) - 1;
  const ocorrencias: Ocorrencia[] = [];

  for (const data of datasDaSerie(item.data, item.recorrencia, { desde: somarDias(de, -recuo), ate })) {
    const excecao = porData.get(data);
    if (excecao?.cancelada || excecao?.movida) continue;
    const o = montar(item, data, horarioDaOcorrencia(item, data, excecao), excecao, fuso);
    if (tocaJanela(o, de, ate)) ocorrencias.push(o);
  }

  for (const excecao of excecoes) {
    if (excecao.cancelada || !excecao.movida) continue;
    if (!ehDataDaSerie(item.data, item.recorrencia, excecao.dataOriginal)) continue;
    const horario = horarioDaOcorrencia(item, excecao.dataOriginal, excecao);
    const o = montar(item, excecao.dataOriginal, horario, excecao, fuso);
    if (tocaJanela(o, de, ate)) ocorrencias.push(o);
  }

  return ocorrencias.sort(compararOcorrencias);
}

export function compararOcorrencias(a: Ocorrencia, b: Ocorrencia): number {
  return (
    a.inicio.getTime() - b.inicio.getTime() ||
    Number(b.diaInteiro) - Number(a.diaInteiro) ||
    a.titulo.localeCompare(b.titulo, "pt-BR") ||
    a.itemId.localeCompare(b.itemId) ||
    a.dataOriginal.localeCompare(b.dataOriginal)
  );
}

/**
 * Sobra alguma ocorrência viva? Série sem fim sempre tem. Usada depois de cancelar
 * ou encerrar: série que ficou vazia é excluída (lição do Yu-book).
 */
export function temOcorrenciaViva(item: ItemDeAgenda, excecoes: readonly Excecao[]): boolean {
  if (!item.recorrencia) return true;
  const ultima = ultimaDataDaSerie(item.data, item.recorrencia);
  if (ultima === null) return item.recorrencia.fim.tipo === "nunca";
  const canceladas = new Set(excecoes.filter((e) => e.cancelada).map((e) => e.dataOriginal));
  return datasDaSerie(item.data, item.recorrencia, { ate: ultima }).some((d) => !canceladas.has(d));
}
