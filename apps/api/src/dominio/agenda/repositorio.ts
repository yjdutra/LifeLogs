import { naoEncontrado } from "../../lib/erros.js";
import { deData, paraData, travar, type Tx } from "../banco/index.js";
import type { ContextoDoUsuario } from "../conta/contexto.js";
import { type DataCivil, somarDias } from "../datas/index.js";
import {
  type DesfazerPontos,
  type PlanoDePontos,
  planejarDesfazerPontos,
  type PontosGravados,
} from "../habitos/pontuacao.js";
import { excecaoDoBanco, itemDoBanco, type LinhaDoItem, type RegistroLido } from "./api.js";
import { colunasDaRegra } from "./colunas.js";
import { compararOcorrencias, expandirOcorrencias } from "./ocorrencias.js";
import type { Excecao, ItemDeAgenda, Ocorrencia } from "./tipos.js";

/**
 * Leitura e gravação de baixo nível da agenda. As regras são as funções puras do
 * domínio (`planejar*`); aqui só se lê, converte e aplica. Todo acesso filtra por
 * `usuarioId`.
 */

export const INCLUIR_NO_ITEM = {
  excecoes: true,
  vinculos: {
    include: { habito: { select: { id: true, nome: true, icone: true, cor: true, arquivadoEm: true } } },
    orderBy: { criadoEm: "asc" },
  },
} as const;

/** Evento único de dia inteiro ocupa até 366 dias (ver `problemasDoItem`). */
const MAIOR_DURACAO_EM_DIAS = 366;

/** O item do usuário, travado (`FOR UPDATE`) até o fim da transação. 404 se não for dele. */
export async function itemDoUsuario(tx: Tx, ctx: ContextoDoUsuario, id: string): Promise<LinhaDoItem> {
  await travar(tx, "itens_de_agenda", id);
  const linha = await tx.itemDeAgenda.findFirst({ where: { id, usuarioId: ctx.usuarioId }, include: INCLUIR_NO_ITEM });
  if (!linha) throw naoEncontrado("Item não encontrado.");
  return linha;
}

export async function lerItem(db: Tx, id: string): Promise<LinhaDoItem> {
  return db.itemDeAgenda.findUniqueOrThrow({ where: { id }, include: INCLUIR_NO_ITEM });
}

/** Colunas de `itens_de_agenda` de um item do domínio. */
export function colunasDoItem(i: Omit<ItemDeAgenda, "id">) {
  const c = colunasDaRegra(i.recorrencia);
  return {
    tipo: i.tipo,
    titulo: i.titulo,
    descricao: i.descricao,
    data: paraData(i.data),
    horaInicio: i.horaInicio,
    duracaoMinutos: i.duracaoMinutos,
    duracaoDias: i.duracaoDias,
    frequencia: c.frequencia,
    intervalo: c.intervalo,
    diasDaSemana: c.diasDaSemana,
    diaDoMes: c.diaDoMes,
    semanaDoMes: c.semanaDoMes,
    diaDaSemanaDoMes: c.diaDaSemanaDoMes,
    repetirAte: c.repetirAte ? paraData(c.repetirAte) : null,
    repetirVezes: c.repetirVezes,
    lembreteMinutosAntes: i.lembreteMinutosAntes,
  };
}

/** Colunas de `excecoes_de_ocorrencia` (sem o item). */
export function colunasDaExcecao(e: Excecao) {
  return {
    dataOriginal: paraData(e.dataOriginal),
    cancelada: e.cancelada,
    novaData: e.movida ? paraData(e.movida.data) : null,
    novaHoraInicio: e.movida ? e.movida.horaInicio : null,
    novaDuracaoMinutos: e.movida ? e.movida.duracaoMinutos : null,
    titulo: e.titulo,
    descricao: e.descricao,
    lembreteProprio: e.lembrete !== null,
    lembreteMinutosAntes: e.lembrete?.minutos ?? null,
  };
}

/* ----------------------------------------------------------------- janela */

/**
 * Os itens que podem ter ocorrência em `[de, ate]`: únicos que começam até 366 dias
 * antes; séries que começaram até `ate` e não acabaram antes de `de`; e qualquer item
 * com ocorrência movida para dentro da janela.
 */
export async function itensNaJanela(
  db: Tx,
  usuarioId: string,
  de: DataCivil,
  ate: DataCivil,
): Promise<LinhaDoItem[]> {
  return db.itemDeAgenda.findMany({
    where: {
      usuarioId,
      OR: [
        {
          frequencia: "unica",
          data: { gte: paraData(somarDias(de, -MAIOR_DURACAO_EM_DIAS)), lte: paraData(ate) },
        },
        {
          frequencia: { not: "unica" },
          data: { lte: paraData(ate) },
          OR: [{ repetirAte: null }, { repetirAte: { gte: paraData(somarDias(de, -1)) } }],
        },
        { excecoes: { some: { novaData: { gte: paraData(de), lte: paraData(ate) } } } },
      ],
    },
    include: INCLUIR_NO_ITEM,
  });
}

export interface OcorrenciaLida {
  ocorrencia: Ocorrencia;
  linha: LinhaDoItem;
  registro: RegistroLido | null;
}

const chave = (itemId: string, data: DataCivil) => `${itemId}|${data}`;

/** As ocorrências que tocam `[de, ate]`, com o registro de cada uma, em ordem. */
export async function ocorrenciasNaJanela(
  db: Tx,
  ctx: ContextoDoUsuario,
  de: DataCivil,
  ate: DataCivil,
): Promise<OcorrenciaLida[]> {
  const linhas = await itensNaJanela(db, ctx.usuarioId, de, ate);
  const expandidas: { ocorrencia: Ocorrencia; linha: LinhaDoItem }[] = [];
  for (const linha of linhas) {
    const item = itemDoBanco(linha);
    for (const ocorrencia of expandirOcorrencias(item, linha.excecoes.map(excecaoDoBanco), de, ate, ctx.fuso)) {
      expandidas.push({ ocorrencia, linha });
    }
  }
  if (expandidas.length === 0) return [];

  const registros = await db.registroDeOcorrencia.findMany({
    where: {
      itemId: { in: [...new Set(expandidas.map((e) => e.linha.id))] },
      dataOcorrencia: { in: [...new Set(expandidas.map((e) => e.ocorrencia.dataOriginal))].map(paraData) },
    },
    select: { itemId: true, dataOcorrencia: true, resultado: true, registradoEm: true, registradoPorIa: true },
  });
  const porChave = new Map(registros.map((r) => [chave(r.itemId, deData(r.dataOcorrencia)), r]));
  return expandidas
    .sort((a, b) => compararOcorrencias(a.ocorrencia, b.ocorrencia))
    .map((e) => ({ ...e, registro: porChave.get(chave(e.linha.id, e.ocorrencia.dataOriginal)) ?? null }));
}

/* ---------------------------------------------------------------- pontos */

/** Os pontos (vivos) de um registro, na forma que as regras de pontuação recebem. */
export interface RegistroComPontos {
  id: string;
  itemId: string;
  dataOcorrencia: Date;
  resultado: RegistroLido["resultado"];
  pontos: {
    id: string;
    habitoId: string;
    origem: "ocorrencia" | "avulso";
    dificuldade: PontosGravados["dificuldade"];
    pontos: number;
    data: Date;
    descricao: string | null;
    contaParaOfensiva: boolean;
    criadoPorIa: boolean;
  }[];
}

export function pontosGravados(r: RegistroComPontos): PontosGravados[] {
  return r.pontos.map((p) => ({
    id: p.id,
    habitoId: p.habitoId,
    origem: p.origem,
    dificuldade: p.dificuldade,
    pontos: p.pontos,
    data: deData(p.data),
    descricao: p.descricao,
    contaParaOfensiva: p.contaParaOfensiva,
  }));
}

/** Desfaz linhas de pontos: apaga, ou desliga do registro e marca `desfeito_em`. */
export async function desfazerPontos(tx: Tx, planos: readonly DesfazerPontos[], agora: Date): Promise<void> {
  const apagar = planos.filter((p) => p.como === "apagar").map((p) => p.id);
  const marcar = planos.filter((p) => p.como === "marcarDesfeito").map((p) => p.id);
  if (marcar.length > 0) {
    await tx.registroDePontos.updateMany({
      where: { id: { in: marcar } },
      data: { desfeitoEm: agora, registroDeOcorrenciaId: null },
    });
  }
  if (apagar.length > 0) await tx.registroDePontos.deleteMany({ where: { id: { in: apagar } } });
}

/**
 * Aplica um plano de pontos ligado a um registro de ocorrência: PRIMEIRO desfaz (desliga
 * o que precisa ficar), depois cria (a unicidade registro+hábito só admite uma linha viva).
 */
export async function aplicarPlanoDePontos(
  tx: Tx,
  ctx: ContextoDoUsuario,
  plano: PlanoDePontos,
  registroId: string,
  porIa: ReadonlyMap<string, boolean> = new Map(),
): Promise<void> {
  await desfazerPontos(tx, plano.desfazer, ctx.agora);
  for (const p of plano.criar) {
    await tx.registroDePontos.create({
      data: {
        usuarioId: ctx.usuarioId,
        habitoId: p.habitoId,
        origem: p.origem,
        registroDeOcorrenciaId: registroId,
        dificuldade: p.dificuldade,
        pontos: p.pontos,
        data: paraData(p.data),
        descricao: p.descricao,
        contaParaOfensiva: p.contaParaOfensiva,
        criadoPorIa: porIa.get(p.habitoId) ?? ctx.porIa,
        criadoEm: ctx.agora,
      },
    });
  }
}

/**
 * Apaga um registro de ocorrência: desfaz os pontos dele ANTES (os que o dia congelado
 * segura ficam desligados e marcados), depois apaga a linha (o CASCADE leva o resto).
 */
export async function removerRegistro(
  tx: Tx,
  registro: RegistroComPontos,
  hoje: DataCivil,
  agora: Date,
): Promise<void> {
  await desfazerPontos(tx, planejarDesfazerPontos(pontosGravados(registro), hoje), agora);
  await tx.registroDeOcorrencia.delete({ where: { id: registro.id } });
}

/**
 * Exclui o item inteiro. Os pontos das ocorrências registradas ficam no histórico:
 * são desligados do registro antes (senão o CASCADE os levaria).
 */
export async function apagarItem(tx: Tx, itemId: string): Promise<void> {
  await tx.registroDePontos.updateMany({
    where: { registroDeOcorrencia: { itemId } },
    data: { registroDeOcorrenciaId: null },
  });
  await tx.itemDeAgenda.delete({ where: { id: itemId } });
}

export const INCLUIR_PONTOS = {
  pontos: {
    where: { desfeitoEm: null },
    select: {
      id: true,
      habitoId: true,
      origem: true,
      dificuldade: true,
      pontos: true,
      data: true,
      descricao: true,
      contaParaOfensiva: true,
      criadoPorIa: true,
    },
  },
} as const;

/** Todos os registros do item, com os pontos vivos. */
export async function registrosDoItem(tx: Tx, itemId: string): Promise<RegistroComPontos[]> {
  return tx.registroDeOcorrencia.findMany({ where: { itemId }, include: INCLUIR_PONTOS });
}
