import { naoEncontrado, regraViolada } from "../../lib/erros.js";
import {
  type DataCivil,
  diasEntre,
  ehDataCivil,
  MINUTOS_NO_DIA,
  maiorData,
  menorData,
  somarDias,
} from "../datas/index.js";
import { normalizarHorario, prepararItem, problemaDoLembrete } from "./item.js";
import {
  dataEfetiva,
  horarioDaOcorrencia,
  ocorrenciaExiste,
  temOcorrenciaViva,
} from "./ocorrencias.js";
import {
  contarDatasAntes,
  datasDaSerie,
  deslocarSerie,
  ehDataDaSerie,
  proximaDataDaSerie,
  regrasIguais,
  ultimaDataDaSerie,
} from "./recorrencia.js";
import type {
  Excecao,
  FimDaSerie,
  Horario,
  ItemDeAgenda,
  LembreteProprio,
  RegistroDeOcorrencia,
  RegraDeRecorrencia,
} from "./tipos.js";

/**
 * Editar e excluir com escopo, como no Google Agenda. As funções aqui só PLANEJAM:
 * devolvem o que gravar, e a camada de banco aplica tudo numa transação.
 *
 * - **esta**: vira exceção da ocorrência (movida e/ou com texto próprio); excluir cancela.
 * - **seguintes** e **todas** (decisões de 2026-12-02, ver decisoes/2026-12-02-modelo-v1.md):
 *   - `data` no pedido é a nova data DA OCORRÊNCIA escolhida, nunca o início da série.
 *     Mudar a data desloca a regra pela diferença de dias (quarta + 1 = quinta), com a
 *     âncora na ocorrência escolhida: ela cai exatamente na data pedida (mensal: "todo
 *     dia 30" arrastado de 30/11 para 01/12 vira "todo dia 1"). Exceções e registros
 *     seguem a ocorrência (`deslocarSerie`: diária e semanal andam `delta` dias; mensal
 *     vai para a data nova do mesmo mês relativo).
 *   - Título, descrição e lembrete valem a partir da ocorrência escolhida ("seguintes")
 *     ou da série inteira ("todas"), passado incluído. O lembrete exige hora: na parte
 *     do passado que ficou sem hora ele não entra; na parte nova, sem hora, é recusado.
 *   - Horário, dias, regra e data valem **de hoje em diante** (no fuso do usuário): o
 *     passado mantém data, status e pontos. Se a ocorrência de hoje já foi registrada,
 *     ela também fica: a mudança vale de amanhã.
 *   - **Nada nasce antes de hoje**: a parte nova começa no maior entre hoje e a data
 *     deslocada; ocorrências que o deslocamento jogaria antes de hoje são descartadas.
 *   - **Sem sobreposição**: a parte antiga termina na véspera do início da parte nova
 *     (o menor entre o corte, em datas antigas, e o início novo). Ocorrências antigas
 *     nessa janela somem; se alguma tiver registro, a edição é recusada.
 *   - Exceções que não acompanham (mês sem o dia, janela, antes de hoje, regra nova que
 *     não gera a data) voltam em `excecoesDescartadas`, para o app avisar. Se uma delas
 *     é de ocorrência movida para um dia que já passou, a edição é recusada.
 *   Por isso a série pode virar até três: a original (passado como era), uma
 *   intermediária (passado com o texto novo) e a nova (texto e agenda novos).
 *
 * Item único ignora o escopo. Registros (concluída, fui, não fui) acompanham a
 * ocorrência. Uma edição nunca leva ocorrência registrada para o futuro nem a faz
 * sumir, e nunca muda o que já passou: isso é recusado (desfaça o registro antes).
 */
export type Escopo = "esta" | "seguintes" | "todas";

export interface MudancasDoItem {
  titulo?: string;
  descricao?: string;
  /** Nova data da ocorrência escolhida (item único: do item). */
  data?: DataCivil;
  horaInicio?: number | null;
  duracaoMinutos?: number | null;
  duracaoDias?: number;
  /** `null` = deixa de repetir. Não vale em "esta". */
  recorrencia?: RegraDeRecorrencia | null;
  /** `null` = sem lembrete. Segue o escopo como o título. */
  lembreteMinutosAntes?: number | null;
}

/** Para onde vai um registro: o próprio item, a série intermediária ou a nova. */
export type SerieDestino = "mesma" | "intermediaria" | "nova";

/**
 * O que fazer com um registro de ocorrência existente (chave = `dataOcorrencia`).
 * - `redatarPontos`: mesma chave, mas a ocorrência mudou de dia: os pontos dela passam
 *   para `dataDosPontos` (com `planejarRedataDePontos`, que respeita o dia congelado);
 * - `mover`: muda a chave e/ou vai para outra série; `dataDosPontos` é onde ela cai;
 * - `remover`: a ocorrência deixou de existir (só em exclusão). Os pontos se desfazem
 *   com `planejarDesfazerPontos`.
 */
export type AjusteDeRegistro =
  | { acao: "redatarPontos"; dataOcorrencia: DataCivil; dataDosPontos: DataCivil }
  | {
      acao: "mover";
      de: DataCivil;
      para: DataCivil;
      serie: SerieDestino;
      dataDosPontos: DataCivil;
    }
  | { acao: "remover"; dataOcorrencia: DataCivil };

/** Série criada por uma divisão (o banco dá o id). Copia vínculos, card e marca de IA. */
export interface SerieNova {
  item: Omit<ItemDeAgenda, "id">;
  excecoes: Excecao[];
}

export type PlanoDeEdicao =
  | { acao: "nada" }
  | {
      acao: "atualizarItem";
      item: ItemDeAgenda;
      /** Apagar estas primeiro (por `dataOriginal`), depois gravar `excecoesGravadas`. */
      excecoesRemovidas: DataCivil[];
      excecoesGravadas: Excecao[];
      registros: AjusteDeRegistro[];
      /** Exceções (como eram) que não acompanharam a mudança. Só para avisar. */
      excecoesDescartadas: Excecao[];
    }
  | { acao: "gravarExcecao"; excecao: Excecao; registros: AjusteDeRegistro[] }
  | { acao: "removerExcecao"; dataOriginal: DataCivil; registros: AjusteDeRegistro[] }
  | {
      acao: "dividirSerie";
      /** O item de sempre (mesmo id), encurtado. */
      original: ItemDeAgenda;
      /** Sobrou sem ocorrência viva: excluir em vez de encerrar. */
      originalFicouVazia: boolean;
      excecoesRemovidasDaOriginal: DataCivil[];
      excecoesGravadasNaOriginal: Excecao[];
      /** Passado com o texto novo ("seguintes" a partir de um dia passado). */
      intermediaria: SerieNova | null;
      nova: Omit<ItemDeAgenda, "id">;
      excecoesDaNova: Excecao[];
      registros: AjusteDeRegistro[];
      /** Exceções (como eram) que não acompanharam a mudança. Só para avisar. */
      excecoesDescartadas: Excecao[];
    };

export type PlanoDeExclusao =
  | { acao: "excluirItem" }
  | { acao: "cancelarOcorrencia"; excecao: Excecao; registros: AjusteDeRegistro[] }
  | {
      acao: "encerrarSerie";
      item: ItemDeAgenda;
      excecoesRemovidas: DataCivil[];
      registros: AjusteDeRegistro[];
    };

export interface PedidoComEscopo {
  escopo: Escopo;
  /** A `dataOriginal` da ocorrência em que o usuário mexeu. Item único: pode faltar. */
  dataOcorrencia?: DataCivil;
}

/* ----------------------------------------------------------------- apoio */

function exigirOcorrencia(
  item: ItemDeAgenda,
  excecoes: readonly Excecao[],
  dataOcorrencia: DataCivil | undefined,
): DataCivil {
  if (dataOcorrencia === undefined) {
    throw regraViolada("Numa série, diga qual ocorrência (dataOcorrencia).");
  }
  if (!ehDataCivil(dataOcorrencia) || !ocorrenciaExiste(item, excecoes, dataOcorrencia)) {
    throw naoEncontrado("Ocorrência não encontrada nesta série.");
  }
  return dataOcorrencia;
}

function semId(item: ItemDeAgenda): Omit<ItemDeAgenda, "id"> {
  const { id: _id, ...resto } = item;
  return resto;
}

function aplicar<T extends Omit<ItemDeAgenda, "id">>(item: T, m: MudancasDoItem): T {
  const definidas = Object.fromEntries(
    Object.entries(m).filter(([, valor]) => valor !== undefined),
  ) as MudancasDoItem;
  return { ...item, ...definidas };
}

const horariosIguais = (a: Horario, b: Horario) =>
  a.data === b.data &&
  a.horaInicio === b.horaInicio &&
  a.duracaoMinutos === b.duracaoMinutos &&
  a.duracaoDias === b.duracaoDias;

const excecoesIguais = (a: Excecao, b: Excecao) => JSON.stringify(a) === JSON.stringify(b);

const itensIguais = (a: ItemDeAgenda, b: ItemDeAgenda) =>
  a.id === b.id &&
  a.tipo === b.tipo &&
  a.titulo === b.titulo &&
  a.descricao === b.descricao &&
  a.lembreteMinutosAntes === b.lembreteMinutosAntes &&
  horariosIguais(a, b) &&
  regrasIguais(a.recorrencia, b.recorrencia);

/** Forma canônica (chaves em ordem fixa), para comparar e gravar. */
function excecao(e: Excecao): Excecao {
  return {
    dataOriginal: e.dataOriginal,
    cancelada: e.cancelada,
    movida: e.movida
      ? { data: e.movida.data, horaInicio: e.movida.horaInicio, duracaoMinutos: e.movida.duracaoMinutos }
      : null,
    titulo: e.titulo,
    descricao: e.descricao,
    lembrete: e.lembrete ? { minutos: e.lembrete.minutos } : null,
  };
}

const excecaoVazia = (e: Excecao) =>
  !e.cancelada && e.movida === null && e.titulo === null && e.descricao === null && e.lembrete === null;

function exigirLembreteValido(minutos: number | null, horaInicio: number | null): void {
  const problema = problemaDoLembrete(minutos, horaInicio);
  if (problema) throw regraViolada(problema);
}

/** O que muda nas exceções de um item: apagar (por chave) e gravar. */
function diferencaDeExcecoes(antes: readonly Excecao[], depois: readonly Excecao[]) {
  const porChave = new Map(antes.map((e) => [e.dataOriginal, excecao(e)]));
  const novas = new Map(depois.map((e) => [e.dataOriginal, excecao(e)]));
  const removidas = [...porChave.keys()].filter((k) => {
    const nova = novas.get(k);
    return !nova || !excecoesIguais(nova, porChave.get(k)!);
  });
  const gravadas = [...novas.values()].filter((e) => {
    const velha = porChave.get(e.dataOriginal);
    return !velha || !excecoesIguais(velha, e);
  });
  return { removidas: removidas.sort(), gravadas: gravadas.sort((a, b) => a.dataOriginal.localeCompare(b.dataOriginal)) };
}

function recusarRegistroNoFuturo(dataNova: DataCivil, dataAntes: DataCivil, hoje: DataCivil): void {
  if (dataNova !== dataAntes && dataNova > hoje) {
    throw regraViolada(
      "Esta ocorrência já foi registrada e iria para um dia futuro. Desfaça o registro antes de mover.",
    );
  }
}

/* ---------------------------------------------------------------- edição */

/**
 * @param hoje o dia local do usuário agora (`hojeDoUsuario`). Decide o que é passado.
 */
export function planejarEdicao(
  item: ItemDeAgenda,
  excecoes: readonly Excecao[],
  registros: readonly RegistroDeOcorrencia[],
  pedido: PedidoComEscopo,
  mudancas: MudancasDoItem,
  hoje: DataCivil,
): PlanoDeEdicao {
  if (mudancas.data !== undefined && !ehDataCivil(mudancas.data)) {
    throw regraViolada("A data é inválida.");
  }
  if (!item.recorrencia) return editarUnico(item, excecoes, registros, mudancas, hoje);
  const chave = exigirOcorrencia(item, excecoes, pedido.dataOcorrencia);
  if (pedido.escopo === "esta") return editarEsta(item, excecoes, registros, chave, mudancas, hoje);
  return editarSerie(item, excecoes, registros, pedido.escopo, chave, mudancas, hoje);
}

function editarUnico(
  item: ItemDeAgenda,
  excecoes: readonly Excecao[],
  registros: readonly RegistroDeOcorrencia[],
  m: MudancasDoItem,
  hoje: DataCivil,
): PlanoDeEdicao {
  const novo = { ...prepararItem(aplicar(semId(item), m)), id: item.id };
  // O registro do item único acompanha o item (e, se ele virou série, a 1ª ocorrência).
  const ajustes: AjusteDeRegistro[] = [];
  for (const { dataOcorrencia: k } of registros) {
    if (k !== item.data) continue;
    recusarRegistroNoFuturo(novo.data, item.data, hoje);
    if (novo.data !== k) {
      ajustes.push({ acao: "mover", de: k, para: novo.data, serie: "mesma", dataDosPontos: novo.data });
    }
  }
  // Pedido que não muda nada (o app reenvia o formulário inteiro): nada a gravar.
  if (itensIguais(novo, item) && excecoes.length === 0 && ajustes.length === 0) return { acao: "nada" };
  return {
    acao: "atualizarItem",
    item: novo,
    // Item único não tem exceção viva: as que houver são restos e saem.
    excecoesRemovidas: excecoes.map((e) => e.dataOriginal),
    excecoesGravadas: [],
    registros: ajustes,
    excecoesDescartadas: [],
  };
}

function editarEsta(
  item: ItemDeAgenda,
  excecoes: readonly Excecao[],
  registros: readonly RegistroDeOcorrencia[],
  chave: DataCivil,
  m: MudancasDoItem,
  hoje: DataCivil,
): PlanoDeEdicao {
  if (m.recorrencia !== undefined) {
    throw regraViolada("A repetição só muda em 'esta e as seguintes' ou 'todas'.");
  }
  if (m.duracaoDias !== undefined && m.duracaoDias !== 1) {
    throw regraViolada("Ocorrência de série ocupa um dia só.");
  }
  const anterior = excecoes.find((e) => e.dataOriginal === chave);
  const atual = horarioDaOcorrencia(item, chave, anterior);
  const novoHorario = normalizarHorario(item.tipo, {
    data: m.data ?? atual.data,
    horaInicio: m.horaInicio !== undefined ? m.horaInicio : atual.horaInicio,
    duracaoMinutos: m.duracaoMinutos !== undefined ? m.duracaoMinutos : atual.duracaoMinutos,
    duracaoDias: 1,
  });
  validarHorarioDeOcorrencia(item.tipo, novoHorario);

  const padrao = normalizarHorario(item.tipo, horarioDaOcorrencia(item, chave, undefined));
  const movida = horariosIguais(novoHorario, padrao)
    ? null
    : {
        data: novoHorario.data,
        horaInicio: novoHorario.horaInicio,
        duracaoMinutos: novoHorario.duracaoMinutos,
      };

  const texto = (campo: "titulo" | "descricao"): string | null => {
    const pedido = m[campo];
    if (pedido === undefined) return anterior?.[campo] ?? null;
    return pedido === item[campo] ? null : pedido;
  };
  const titulo = texto("titulo");
  if (titulo !== null && titulo.trim().length === 0) throw regraViolada("O título é obrigatório.");
  const descricao = texto("descricao");

  // Lembrete próprio só quando difere do da série; vale o horário final da ocorrência.
  const pedidoDeLembrete = m.lembreteMinutosAntes;
  const lembrete: LembreteProprio | null =
    pedidoDeLembrete === undefined
      ? (anterior?.lembrete ?? null)
      : pedidoDeLembrete === item.lembreteMinutosAntes
        ? null
        : { minutos: pedidoDeLembrete };
  exigirLembreteValido(lembrete ? lembrete.minutos : item.lembreteMinutosAntes, novoHorario.horaInicio);

  const registrosAjustados: AjusteDeRegistro[] = [];
  if (registros.some((r) => r.dataOcorrencia === chave)) {
    recusarRegistroNoFuturo(novoHorario.data, atual.data, hoje);
    if (novoHorario.data !== atual.data) {
      registrosAjustados.push({
        acao: "redatarPontos",
        dataOcorrencia: chave,
        dataDosPontos: novoHorario.data,
      });
    }
  }

  if (movida === null && titulo === null && descricao === null && lembrete === null) {
    return anterior
      ? { acao: "removerExcecao", dataOriginal: chave, registros: registrosAjustados }
      : { acao: "nada" };
  }
  const nova: Excecao = { dataOriginal: chave, cancelada: false, movida, titulo, descricao, lembrete };
  return { acao: "gravarExcecao", excecao: nova, registros: registrosAjustados };
}

function validarHorarioDeOcorrencia(tipo: ItemDeAgenda["tipo"], h: Horario): void {
  if (!ehDataCivil(h.data)) throw regraViolada("A data é inválida.");
  const { horaInicio: hora, duracaoMinutos: dur } = h;
  if (hora !== null && (!Number.isInteger(hora) || hora < 0 || hora >= MINUTOS_NO_DIA)) {
    throw regraViolada("A hora vai de 00:00 a 23:59.");
  }
  if (tipo === "evento" && hora !== null) {
    if (dur === null || !Number.isInteger(dur) || dur < 1 || dur > MINUTOS_NO_DIA) {
      throw regraViolada("Evento que se repete dura de 1 minuto a 24 horas.");
    }
  }
}

/* -------------------------------------------- "esta e as seguintes" e "todas" */

/** Um pedaço da série depois da edição, em datas da regra ANTIGA: `[de, ate]`. */
interface Segmento {
  de: DataCivil;
  ate: DataCivil | null;
  comTexto: boolean;
  comAgenda: boolean;
}

interface SegmentoPronto {
  item: Omit<ItemDeAgenda, "id">;
  excecoes: Excecao[];
  /** Chave antiga → chave neste segmento (null = a ocorrência some). */
  chaveNova(k: DataCivil): DataCivil | null;
  contem(k: DataCivil): boolean;
  /** Chaves antigas cujas exceções vieram para cá (ou ficaram vazias de propósito). */
  acompanharam: Set<DataCivil>;
}

/** Trava do laço que procura a primeira ocorrência deslocada de hoje em diante. */
const MAX_DESCARTADAS = 10_000;

function editarSerie(
  item: ItemDeAgenda,
  excecoes: readonly Excecao[],
  registros: readonly RegistroDeOcorrencia[],
  escopo: "seguintes" | "todas",
  chave: DataCivil,
  m: MudancasDoItem,
  hoje: DataCivil,
): PlanoDeEdicao {
  const regra = item.recorrencia!;
  const delta = m.data !== undefined ? diasEntre(chave, m.data) : 0;
  // Primeira ocorrência que recebe o texto novo.
  const desdeTexto = escopo === "todas" ? item.data : chave;

  const textoMuda =
    (m.titulo !== undefined && m.titulo !== item.titulo) ||
    (m.descricao !== undefined && m.descricao !== item.descricao) ||
    (m.lembreteMinutosAntes !== undefined && m.lembreteMinutosAntes !== item.lembreteMinutosAntes);
  const horario = (h: Horario) => normalizarHorario(item.tipo, { ...h, data: item.data });
  const horarioMuda = !horariosIguais(
    horario(item),
    horario({
      data: item.data,
      horaInicio: m.horaInicio !== undefined ? m.horaInicio : item.horaInicio,
      duracaoMinutos: m.duracaoMinutos !== undefined ? m.duracaoMinutos : item.duracaoMinutos,
      duracaoDias: m.duracaoDias ?? item.duracaoDias,
    }),
  );
  const regraMuda = m.recorrencia !== undefined && !regrasIguais(m.recorrencia, regra);
  const agendaMuda = horarioMuda || regraMuda || delta !== 0;

  // Corte da agenda (data da regra antiga a partir da qual vale a agenda nova): hoje,
  // ou a ocorrência escolhida em "seguintes" se for depois, ou o dia seguinte à última
  // ocorrência registrada no lugar de sempre (registrada já é passado). A registrada
  // que foi movida (exceção) não segura o corte: ela fica onde está (ver abaixo).
  const movidas = new Set(excecoes.filter((e) => e.movida).map((e) => e.dataOriginal));
  let corteAgenda: DataCivil | null = null;
  if (agendaMuda) {
    corteAgenda = maiorData(desdeTexto, hoje);
    for (const { dataOcorrencia: k } of registros) {
      if (!movidas.has(k) && dataEfetiva(item, excecoes, k) !== null) {
        corteAgenda = maiorData(corteAgenda, somarDias(k, 1));
      }
    }
  }

  // Os pedaços, em datas da regra antiga.
  const inicios = new Set<DataCivil>([item.data]);
  if (textoMuda && desdeTexto > item.data) inicios.add(desdeTexto);
  if (corteAgenda !== null && corteAgenda > item.data) inicios.add(corteAgenda);
  const ordenados = [...inicios].sort();
  const segmentos: Segmento[] = ordenados.map((de, i) => {
    const proximo = ordenados[i + 1];
    return {
      de,
      ate: proximo === undefined ? null : somarDias(proximo, -1),
      comTexto: textoMuda && de >= desdeTexto,
      comAgenda: corteAgenda !== null && de >= corteAgenda,
    };
  });

  const ultima = ultimaDataDaSerie(item.data, regra);
  /**
   * Título, descrição e lembrete pedidos. Com `soComHora`, o lembrete não entra em
   * pedaço sem hora (o passado de uma série que ganhou hora agora); sem, entra sempre e
   * a validação recusa o pedaço sem hora.
   */
  const texto = <T extends Omit<ItemDeAgenda, "id">>(i: T, soComHora = false): T => {
    const t = { ...i, titulo: m.titulo ?? i.titulo, descricao: m.descricao ?? i.descricao };
    if (m.lembreteMinutosAntes === undefined || (soComHora && t.horaInicio === null)) return t;
    return { ...t, lembreteMinutosAntes: m.lembreteMinutosAntes };
  };
  // A escolhida que já caiu no passado (movida para lá) fica onde está.
  const escolhidaNoPassado = (dataEfetiva(item, excecoes, chave) ?? chave) < hoje;

  /** As datas antigas em `[de, ate]` como uma série (mesma regra, fim ajustado). */
  function fatiar(de: DataCivil, ate: DataCivil | null): Omit<ItemDeAgenda, "id"> | null {
    const primeira = proximaDataDaSerie(item.data, regra, maiorData(de, item.data));
    if (primeira === null || (ate !== null && primeira > ate)) return null;
    let fim: FimDaSerie;
    if (ate !== null) fim = { tipo: "ate", data: ultima ? menorData(ate, ultima) : ate };
    else if (regra.fim.tipo === "vezes") {
      fim = { tipo: "vezes", vezes: regra.fim.vezes - contarDatasAntes(item.data, regra, primeira) };
    } else fim = regra.fim;
    return { ...semId(item), data: primeira, recorrencia: { ...regra, fim } };
  }

  /** Exceção da ocorrência escolhida: perde o que esta edição redefine. */
  function limparEscolhida(e: Excecao, agenda: boolean): Excecao {
    if (e.dataOriginal !== chave) return e;
    return {
      ...e,
      movida: agenda && !escolhidaNoPassado ? null : e.movida,
      titulo: m.titulo !== undefined ? null : e.titulo,
      descricao: m.descricao !== undefined ? null : e.descricao,
      lembrete: m.lembreteMinutosAntes !== undefined ? null : e.lembrete,
    };
  }

  function segmentoComAgendaAntiga(s: Segmento): SegmentoPronto | null {
    const base = fatiar(s.de, s.ate);
    if (base === null) return null;
    const contem = (k: DataCivil) => k >= s.de && (s.ate === null || k <= s.ate);
    const doSegmento = excecoes.filter((e) => contem(e.dataOriginal));
    return {
      item: s.comTexto ? texto(base, agendaMuda) : base,
      excecoes: doSegmento
        .map((e) => (s.comTexto ? limparEscolhida(e, false) : e))
        .filter((e) => !excecaoVazia(e)),
      chaveNova: (k) => k,
      contem,
      acompanharam: new Set(doSegmento.map((e) => e.dataOriginal)),
    };
  }

  function segmentoComAgendaNova(s: Segmento): SegmentoPronto | null {
    const contem = (k: DataCivil) => k >= s.de;
    const comHorario = <T extends Omit<ItemDeAgenda, "id">>(i: T): T =>
      aplicar(i, {
        horaInicio: m.horaInicio,
        duracaoMinutos: m.duracaoMinutos,
        duracaoDias: m.duracaoDias,
      });

    let nova: Omit<ItemDeAgenda, "id">;
    let chaveNova: (k: DataCivil) => DataCivil | null;

    if (m.recorrencia === null) {
      // Deixa de repetir: sobra a ocorrência escolhida, se ela não for passado nem
      // cair antes de hoje.
      if (chave < s.de) return null;
      const data = m.data ?? chave;
      if (data < hoje) return null;
      nova = prepararItem(comHorario(texto({ ...semId(item), data, recorrencia: null })));
      chaveNova = (k) => (k === chave ? nova.data : null);
    } else if (m.recorrencia !== undefined && regraMuda) {
      // Regra nova dita pelo usuário: as chaves que ela ainda gera ficam; a escolhida
      // vai para a primeira data da regra nova a partir da data pedida. Nada antes de hoje.
      const base = fatiar(s.de, null);
      const ancora = maiorData(base ? somarDias(base.data, delta) : s.de, hoje);
      nova = prepararItem(comHorario(texto({ ...semId(item), data: ancora, recorrencia: m.recorrencia })));
      const regraNova = nova.recorrencia!;
      const escolhida =
        chave >= s.de && m.data !== undefined ? proximaDataDaSerie(nova.data, regraNova, m.data) : null;
      chaveNova = (k) => {
        if (k === chave && escolhida !== null) return escolhida;
        return ehDataDaSerie(nova.data, regraNova, k) ? k : null;
      };
    } else {
      // Mesma regra, deslocada com a âncora na escolhida (`deslocarSerie`). A parte
      // nova começa na primeira imagem de hoje em diante; as antigas cuja imagem cairia
      // antes de hoje são descartadas.
      const desloc = deslocarSerie(item.data, regra, chave, m.data ?? chave);
      let primeira = proximaDataDaSerie(item.data, regra, s.de);
      for (let n = 0; primeira !== null; n++) {
        const imagem = desloc.imagem(primeira);
        if (imagem !== null && imagem >= hoje) break;
        primeira = n < MAX_DESCARTADAS ? proximaDataDaSerie(item.data, regra, somarDias(primeira, 1)) : null;
      }
      if (primeira === null) return null;
      const k0 = primeira;
      const inicio = desloc.imagem(k0)!;
      let fim = desloc.regra.fim;
      if (fim.tipo === "vezes") {
        // Quantas datas a regra nova dá até a imagem da última antiga.
        const ate = desloc.ultimoDia!;
        const vezes = datasDaSerie(inicio, { ...desloc.regra, fim: { tipo: "ate", data: ate } }, { ate }).length;
        if (vezes < 1) return null;
        fim = { tipo: "vezes", vezes };
      } else if (fim.tipo === "ate" && fim.data < inicio) {
        return null;
      }
      nova = prepararItem(comHorario(texto({ ...semId(item), data: inicio, recorrencia: { ...desloc.regra, fim } })));
      const novaRegra = nova.recorrencia!;
      const novaData = nova.data;
      const cache = new Map<DataCivil, DataCivil | null>();
      chaveNova = (k) => {
        if (k < k0) return null;
        if (!cache.has(k)) {
          const imagem = desloc.imagem(k);
          cache.set(k, imagem !== null && ehDataDaSerie(novaData, novaRegra, imagem) ? imagem : null);
        }
        return cache.get(k)!;
      };
    }

    // Exceções seguem a ocorrência; a escolhida perde o que a edição redefine. Se duas
    // caírem na mesma chave, fica a da escolhida.
    const porChave = new Map<DataCivil, { excecao: Excecao; de: DataCivil }>();
    const acompanharam = new Set<DataCivil>();
    const ordem = [...excecoes].sort((a, b) => Number(a.dataOriginal === chave) - Number(b.dataOriginal === chave));
    for (const e of ordem) {
      if (!contem(e.dataOriginal)) continue;
      const k = chaveNova(e.dataOriginal);
      if (k === null) continue;
      const limpa = limparEscolhida({ ...e, dataOriginal: k }, true);
      if (excecaoVazia(limpa)) {
        if (e.dataOriginal === chave) {
          porChave.delete(k);
          acompanharam.add(e.dataOriginal);
        }
        continue;
      }
      if (nova.recorrencia) porChave.set(k, { excecao: limpa, de: e.dataOriginal });
    }
    for (const { de } of porChave.values()) acompanharam.add(de);
    const ordenadas = [...porChave.values()]
      .map((x) => x.excecao)
      .sort((a, b) => a.dataOriginal.localeCompare(b.dataOriginal));
    return { item: nova, excecoes: ordenadas, chaveNova, contem, acompanharam };
  }

  // A parte nova primeiro: o início dela decide onde a antiga termina (sem sobreposição).
  const segmentoNovo = segmentos.find((s) => s.comAgenda);
  const novo = segmentoNovo ? segmentoComAgendaNova(segmentoNovo) : null;
  const limite =
    segmentoNovo && novo ? somarDias(menorData(segmentoNovo.de, novo.item.data), -1) : null;

  const prontos: SegmentoPronto[] = [];
  const acompanharam = new Set<DataCivil>();
  for (const s of segmentos) {
    let pronto: SegmentoPronto | null;
    if (s.comAgenda) pronto = novo;
    else if (limite !== null && s.de > limite) pronto = null;
    else {
      const ate = limite === null ? s.ate : s.ate === null ? limite : menorData(s.ate, limite);
      pronto = segmentoComAgendaAntiga({ ...s, ate });
    }
    if (pronto === null) continue;
    for (const k of pronto.acompanharam) acompanharam.add(k);
    // Pedaço sem ocorrência viva some (o primeiro, não: é o item; o banco o exclui).
    const vivo = temOcorrenciaViva({ ...pronto.item, id: "" }, pronto.excecoes);
    if (prontos.length > 0 && !vivo && !registros.some((r) => pronto.contem(r.dataOcorrencia))) {
      continue;
    }
    prontos.push(pronto);
  }
  if (prontos.length === 0) {
    throw regraViolada("A mudança não deixaria nenhuma ocorrência de hoje em diante.");
  }
  if (prontos.length > 3) throw new Error("Edição de série em mais de três pedaços.");
  for (const p of prontos) exigirLembreteValido(p.item.lembreteMinutosAntes, p.item.horaInicio);

  const destino = (i: number): SerieDestino =>
    i === 0 ? "mesma" : i === prontos.length - 1 ? "nova" : "intermediaria";

  // Registros: seguem a ocorrência; nunca somem nem vão para o futuro.
  const ajustes: AjusteDeRegistro[] = [];
  const ocupadas = new Set<string>();
  for (const { dataOcorrencia: k } of registros) {
    const antes = dataEfetiva(item, excecoes, k);
    if (antes === null) continue; // já não era ocorrência: não é desta edição
    const i = prontos.findIndex((p) => p.contem(k));
    const pronto = prontos[i];
    const para = pronto?.chaveNova(k) ?? null;
    const depois =
      pronto && para !== null ? dataEfetiva({ ...pronto.item, id: "" }, pronto.excecoes, para) : null;
    if (!pronto || para === null || depois === null) {
      throw regraViolada(
        "A mudança tiraria da série uma ocorrência já registrada. Desfaça o registro antes.",
      );
    }
    recusarRegistroNoFuturo(depois, antes, hoje);
    const lugar = `${i}|${para}`;
    if (ocupadas.has(lugar)) {
      throw regraViolada("Duas ocorrências registradas cairiam no mesmo dia da série.");
    }
    ocupadas.add(lugar);
    const serie = destino(i);
    if (serie !== "mesma" || para !== k) {
      ajustes.push({ acao: "mover", de: k, para, serie, dataDosPontos: depois });
    } else if (depois !== antes) {
      ajustes.push({ acao: "redatarPontos", dataOcorrencia: k, dataDosPontos: depois });
    }
  }

  // Exceções que não acompanharam (só as de datas que a regra antiga gera: as outras já
  // eram restos). Ocorrência movida para um dia que já passou não pode sumir.
  const excecoesDescartadas = excecoes
    .filter((e) => !excecaoVazia(e) && !acompanharam.has(e.dataOriginal))
    .filter((e) => ehDataDaSerie(item.data, regra, e.dataOriginal))
    .map(excecao)
    .sort((a, b) => a.dataOriginal.localeCompare(b.dataOriginal));
  const passadaSumiria = excecoesDescartadas.find((e) => !e.cancelada && e.movida && e.movida.data < hoje);
  if (passadaSumiria) {
    throw regraViolada(
      `A ocorrência de ${passadaSumiria.dataOriginal} foi movida para ${passadaSumiria.movida!.data}, ` +
        "que já passou, e sairia da série com esta mudança. Desfaça a mudança dela antes.",
    );
  }

  const [primeiro, ...resto] = prontos as [SegmentoPronto, ...SegmentoPronto[]];
  const original: ItemDeAgenda = { ...primeiro.item, id: item.id };
  const daOriginal = diferencaDeExcecoes(excecoes, primeiro.excecoes);

  if (resto.length === 0) {
    const igual =
      itensIguais(original, item) &&
      daOriginal.removidas.length === 0 &&
      daOriginal.gravadas.length === 0 &&
      ajustes.length === 0 &&
      excecoesDescartadas.length === 0;
    if (igual) return { acao: "nada" };
    return {
      acao: "atualizarItem",
      item: original,
      excecoesRemovidas: daOriginal.removidas,
      excecoesGravadas: daOriginal.gravadas,
      registros: ajustes,
      excecoesDescartadas,
    };
  }

  const nova = resto.at(-1)!;
  const intermediaria = resto.length === 2 ? resto[0]! : null;
  return {
    acao: "dividirSerie",
    original,
    originalFicouVazia: !temOcorrenciaViva(original, primeiro.excecoes),
    excecoesRemovidasDaOriginal: daOriginal.removidas,
    excecoesGravadasNaOriginal: daOriginal.gravadas,
    intermediaria: intermediaria
      ? { item: intermediaria.item, excecoes: intermediaria.excecoes.map(excecao) }
      : null,
    nova: nova.item,
    excecoesDaNova: nova.excecoes.map(excecao),
    registros: ajustes,
    excecoesDescartadas,
  };
}

/* -------------------------------------------------------------- exclusão */

/**
 * Exclusão é pedido explícito: apaga também o passado do escopo, e os registros das
 * ocorrências apagadas saem (os pontos se desfazem com `planejarDesfazerPontos`).
 * "todas" exclui o item; os pontos dele ficam no histórico (`planejarExclusaoDoItem`).
 */
export function planejarExclusao(
  item: ItemDeAgenda,
  excecoes: readonly Excecao[],
  registros: readonly RegistroDeOcorrencia[],
  pedido: PedidoComEscopo,
): PlanoDeExclusao {
  if (!item.recorrencia || pedido.escopo === "todas") return { acao: "excluirItem" };
  const chave = exigirOcorrencia(item, excecoes, pedido.dataOcorrencia);

  if (pedido.escopo === "esta") {
    const cancelada: Excecao = {
      dataOriginal: chave,
      cancelada: true,
      movida: null,
      titulo: null,
      descricao: null,
      lembrete: null,
    };
    const depois = [...excecoes.filter((e) => e.dataOriginal !== chave), cancelada];
    if (!temOcorrenciaViva(item, depois)) return { acao: "excluirItem" };
    return {
      acao: "cancelarOcorrencia",
      excecao: cancelada,
      registros: registros
        .filter((r) => r.dataOcorrencia === chave)
        .map((r) => ({ acao: "remover", dataOcorrencia: r.dataOcorrencia })),
    };
  }

  // seguintes
  if (chave <= item.data) return { acao: "excluirItem" };
  const encerrado: ItemDeAgenda = {
    ...item,
    recorrencia: { ...item.recorrencia, fim: { tipo: "ate", data: somarDias(chave, -1) } },
  };
  const ficam = excecoes.filter((e) => e.dataOriginal < chave);
  if (!temOcorrenciaViva(encerrado, ficam)) return { acao: "excluirItem" };
  return {
    acao: "encerrarSerie",
    item: encerrado,
    excecoesRemovidas: excecoes.filter((e) => e.dataOriginal >= chave).map((e) => e.dataOriginal),
    registros: registros
      .filter((r) => r.dataOcorrencia >= chave && dataEfetiva(item, excecoes, r.dataOcorrencia) !== null)
      .map((r) => ({ acao: "remover", dataOcorrencia: r.dataOcorrencia })),
  };
}
