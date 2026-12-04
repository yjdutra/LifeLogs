import type {
  ConvertItemRequest,
  CreateItemRequest,
  DeleteItemQuery,
  DeleteItemResponse,
  Difficulty,
  DiscardedException,
  Item,
  UpdateItemRequest,
  UpdateItemResponse,
} from "@lifelogs/shared";
import { naoEncontrado, regraViolada } from "../../lib/erros.js";
import { prisma } from "../../lib/prisma.js";
import { deData, emTransacao, paraData, type Tx } from "../banco/index.js";
import type { ContextoDoUsuario } from "../conta/contexto.js";
import type { DataCivil } from "../datas/index.js";
import { hojeDoUsuario, planejarRedataDePontos } from "../habitos/pontuacao.js";
import { DIFICULDADE_DA_API } from "../habitos/repositorio.js";
import {
  ESCOPO_DA_API,
  excecaoDoBanco,
  horaOuNulo,
  itemDoBanco,
  itemParaApi,
  type LinhaDoItem,
  minutosDaHora,
  regraDaApi,
  TIPO_DA_API,
} from "./api.js";
import { planejarConversao } from "./conversao.js";
import {
  type AjusteDeRegistro,
  type MudancasDoItem,
  planejarEdicao,
  planejarExclusao,
  type SerieDestino,
  type SerieNova,
} from "./escopo.js";
import { prepararItem } from "./item.js";
import {
  aplicarPlanoDePontos,
  apagarItem,
  colunasDaExcecao,
  colunasDoItem,
  INCLUIR_NO_ITEM,
  itemDoUsuario,
  lerItem,
  pontosGravados,
  type RegistroComPontos,
  registrosDoItem,
  removerRegistro,
} from "./repositorio.js";
import type { Excecao, ItemDeAgenda } from "./tipos.js";

/**
 * Gravação da agenda: cada função abre UMA transação, trava o item, calcula `hoje` uma
 * vez (fuso da conta), pede o plano às regras puras (`planejarEdicao`, `planejarExclusao`,
 * `planejarConversao`) e o aplica. Ordem fixa: pontos se desfazem/desligam antes de
 * qualquer registro sair; séries novas de uma divisão copiam vínculos, card e marca de IA.
 */

/* ------------------------------------------------------------------- apoio */

async function exigirCard(tx: Tx, ctx: ContextoDoUsuario, cardId: string | null): Promise<void> {
  if (cardId === null) return;
  const card = await tx.card.findFirst({ where: { id: cardId, etapa: { projeto: { usuarioId: ctx.usuarioId } } } });
  if (!card) throw naoEncontrado("Card não encontrado.");
}

/** Hábitos do usuário, não arquivados, sem repetição. */
async function exigirHabitosParaVinculo(tx: Tx, ctx: ContextoDoUsuario, ids: readonly string[]): Promise<void> {
  if (new Set(ids).size !== ids.length) throw regraViolada("O mesmo hábito aparece duas vezes.");
  if (ids.length === 0) return;
  const habitos = await tx.habito.findMany({
    where: { id: { in: [...ids] }, usuarioId: ctx.usuarioId },
    select: { id: true, arquivadoEm: true },
  });
  if (habitos.length !== ids.length) throw naoEncontrado("Hábito não encontrado.");
  if (habitos.some((h) => h.arquivadoEm !== null)) {
    throw regraViolada("Hábito arquivado não recebe novos itens. Desarquive antes.");
  }
}

function descartadasParaApi(lista: readonly Excecao[]): DiscardedException[] {
  // Cancelada que não acompanhou não tem o que avisar: a ocorrência já não existia.
  return lista
    .filter((e) => !e.cancelada)
    .map((e) => ({
      originalDate: e.dataOriginal,
      movedTo: e.movida
        ? { date: e.movida.data, startTime: horaOuNulo(e.movida.horaInicio), durationMinutes: e.movida.duracaoMinutos }
        : null,
      title: e.titulo,
      description: e.descricao,
      ...(e.lembrete ? { reminderMinutesBefore: e.lembrete.minutos } : {}),
    }));
}

/* ------------------------------------------------------------------- criar */

export async function criarItem(ctx: ContextoDoUsuario, entrada: CreateItemRequest): Promise<Item> {
  const pronto = prepararItem({
    tipo: TIPO_DA_API[entrada.type],
    titulo: entrada.title.trim(),
    descricao: entrada.description,
    data: entrada.date,
    horaInicio: entrada.startTime === null ? null : minutosDaHora(entrada.startTime),
    duracaoMinutos: entrada.durationMinutes,
    duracaoDias: entrada.durationDays,
    recorrencia: entrada.recurrence === null ? null : regraDaApi(entrada.recurrence),
    lembreteMinutosAntes: entrada.reminderMinutesBefore,
  });
  return emTransacao(async (tx) => {
    await exigirHabitosParaVinculo(tx, ctx, entrada.links.map((l) => l.habitId));
    await exigirCard(tx, ctx, entrada.cardId);
    const criado = await tx.itemDeAgenda.create({
      data: {
        usuarioId: ctx.usuarioId,
        ...colunasDoItem(pronto),
        cardId: entrada.cardId,
        criadoPorIa: ctx.porIa,
        criadoEm: ctx.agora,
        vinculos: {
          create: entrada.links.map((l) => ({
            habitoId: l.habitId,
            dificuldade: DIFICULDADE_DA_API[l.difficulty],
          })),
        },
      },
      include: INCLUIR_NO_ITEM,
    });
    return itemParaApi(criado);
  });
}

export async function obterItem(ctx: ContextoDoUsuario, id: string): Promise<Item> {
  const linha = await prisma.itemDeAgenda.findFirst({ where: { id, usuarioId: ctx.usuarioId }, include: INCLUIR_NO_ITEM });
  if (!linha) throw naoEncontrado("Item não encontrado.");
  return itemParaApi(linha);
}

/* ------------------------------------------------------------------ editar */

function mudancasDaApi(e: UpdateItemRequest): MudancasDoItem {
  const m: MudancasDoItem = {};
  if (e.title !== undefined) m.titulo = e.title.trim();
  if (e.description !== undefined) m.descricao = e.description;
  if (e.date !== undefined) m.data = e.date;
  if (e.startTime !== undefined) m.horaInicio = e.startTime === null ? null : minutosDaHora(e.startTime);
  if (e.durationMinutes !== undefined) m.duracaoMinutos = e.durationMinutes;
  if (e.durationDays !== undefined) m.duracaoDias = e.durationDays;
  if (e.recurrence !== undefined) m.recorrencia = e.recurrence === null ? null : regraDaApi(e.recurrence);
  if (e.reminderMinutesBefore !== undefined) m.lembreteMinutosAntes = e.reminderMinutesBefore;
  return m;
}

/** Cria uma série de uma divisão, copiando vínculos, card e marca de IA da original. */
async function criarSerieDaDivisao(
  tx: Tx,
  ctx: ContextoDoUsuario,
  original: LinhaDoItem,
  serie: SerieNova,
): Promise<string> {
  const criado = await tx.itemDeAgenda.create({
    data: {
      usuarioId: ctx.usuarioId,
      ...colunasDoItem(serie.item),
      cardId: original.cardId,
      criadoPorIa: original.criadoPorIa,
      criadoEm: ctx.agora,
      excecoes: { create: serie.excecoes.map(colunasDaExcecao) },
      vinculos: {
        create: original.vinculos.map((v) => ({ habitoId: v.habitoId, dificuldade: v.dificuldade })),
      },
    },
  });
  return criado.id;
}

async function atualizarColunas(tx: Tx, item: ItemDeAgenda): Promise<void> {
  const { id, ...resto } = item;
  await tx.itemDeAgenda.update({ where: { id }, data: colunasDoItem(resto) });
}

async function trocarExcecoes(
  tx: Tx,
  itemId: string,
  removidas: readonly DataCivil[],
  gravadas: readonly Excecao[],
): Promise<void> {
  const chaves = [...new Set([...removidas, ...gravadas.map((e) => e.dataOriginal)])];
  if (chaves.length > 0) {
    await tx.excecaoDeOcorrencia.deleteMany({ where: { itemId, dataOriginal: { in: chaves.map(paraData) } } });
  }
  if (gravadas.length > 0) {
    await tx.excecaoDeOcorrencia.createMany({ data: gravadas.map((e) => ({ itemId, ...colunasDaExcecao(e) })) });
  }
}

/**
 * Aplica os ajustes de registros de um plano. `mover` passa por uma data provisória
 * (ano 1000) antes da final: numa série deslocada, A→B e B→C não colidem no UNIQUE
 * (item, data). Os pontos de quem mudou de dia vão com `planejarRedataDePontos`.
 */
async function aplicarAjustesDeRegistros(
  tx: Tx,
  ctx: ContextoDoUsuario,
  hoje: DataCivil,
  ajustes: readonly AjusteDeRegistro[],
  registros: readonly RegistroComPontos[],
  destinos: Record<SerieDestino, string | null>,
): Promise<void> {
  const porData = new Map(registros.map((r) => [deData(r.dataOcorrencia), r]));
  const achar = (data: DataCivil) => {
    const r = porData.get(data);
    if (!r) throw new Error(`Plano cita registro inexistente em ${data}.`);
    return r;
  };
  const redatar = async (r: RegistroComPontos, dataDosPontos: DataCivil) => {
    const plano = planejarRedataDePontos(pontosGravados(r), dataDosPontos, hoje);
    const porIa = new Map(r.pontos.map((p) => [p.habitoId, p.criadoPorIa]));
    await aplicarPlanoDePontos(tx, ctx, plano, r.id, porIa);
  };

  const movidos = ajustes.filter((a) => a.acao === "mover");
  for (const [i, a] of movidos.entries()) {
    const destino = destinos[a.serie];
    if (!destino) throw new Error(`Plano move registro para a série ${a.serie}, que não existe.`);
    await tx.registroDeOcorrencia.update({
      where: { id: achar(a.de).id },
      data: { itemId: destino, dataOcorrencia: new Date(Date.UTC(1000, 0, 1 + i)) },
    });
  }
  for (const a of movidos) {
    const r = achar(a.de);
    await tx.registroDeOcorrencia.update({ where: { id: r.id }, data: { dataOcorrencia: paraData(a.para) } });
    await redatar(r, a.dataDosPontos);
  }
  for (const a of ajustes) {
    if (a.acao === "redatarPontos") await redatar(achar(a.dataOcorrencia), a.dataDosPontos);
    else if (a.acao === "remover") await removerRegistro(tx, achar(a.dataOcorrencia), hoje, ctx.agora);
  }
}

/**
 * `PATCH /items/:id`: edição com escopo (`planejarEdicao`). Devolve o item, as séries
 * criadas pela divisão e as exceções que não acompanharam (para o app avisar).
 */
export async function editarItem(
  ctx: ContextoDoUsuario,
  id: string,
  entrada: UpdateItemRequest,
): Promise<UpdateItemResponse> {
  return emTransacao(async (tx) => {
    const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
    const linha = await itemDoUsuario(tx, ctx, id);
    const registros = await registrosDoItem(tx, id);
    const plano = planejarEdicao(
      itemDoBanco(linha),
      linha.excecoes.map(excecaoDoBanco),
      registros.map((r) => ({ dataOcorrencia: deData(r.dataOcorrencia), resultado: r.resultado })),
      {
        escopo: ESCOPO_DA_API[entrada.scope],
        ...(entrada.occurrenceDate !== undefined ? { dataOcorrencia: entrada.occurrenceDate } : {}),
      },
      mudancasDaApi(entrada),
      hoje,
    );

    const sem = (changed: boolean): UpdateItemResponse => ({
      changed,
      item: null,
      createdItems: [],
      deletedItemIds: [],
      discardedExceptions: [],
    });
    const destinos: Record<SerieDestino, string | null> = { mesma: id, intermediaria: null, nova: null };

    switch (plano.acao) {
      case "nada":
        return { ...sem(false), item: itemParaApi(linha) };

      case "atualizarItem":
        await atualizarColunas(tx, plano.item);
        await trocarExcecoes(tx, id, plano.excecoesRemovidas, plano.excecoesGravadas);
        await aplicarAjustesDeRegistros(tx, ctx, hoje, plano.registros, registros, destinos);
        return {
          ...sem(true),
          item: itemParaApi(await lerItem(tx, id)),
          discardedExceptions: descartadasParaApi(plano.excecoesDescartadas),
        };

      case "gravarExcecao":
        await trocarExcecoes(tx, id, [], [plano.excecao]);
        await aplicarAjustesDeRegistros(tx, ctx, hoje, plano.registros, registros, destinos);
        return { ...sem(true), item: itemParaApi(await lerItem(tx, id)) };

      case "removerExcecao":
        await trocarExcecoes(tx, id, [plano.dataOriginal], []);
        await aplicarAjustesDeRegistros(tx, ctx, hoje, plano.registros, registros, destinos);
        return { ...sem(true), item: itemParaApi(await lerItem(tx, id)) };

      case "dividirSerie": {
        // 1) séries novas (copiam vínculos, card, IA); 2) a original encurtada;
        // 3) registros seguem a ocorrência; 4) original vazia sai.
        if (plano.intermediaria) {
          destinos.intermediaria = await criarSerieDaDivisao(tx, ctx, linha, plano.intermediaria);
        }
        destinos.nova = await criarSerieDaDivisao(tx, ctx, linha, {
          item: plano.nova,
          excecoes: plano.excecoesDaNova,
        });
        await atualizarColunas(tx, plano.original);
        await trocarExcecoes(tx, id, plano.excecoesRemovidasDaOriginal, plano.excecoesGravadasNaOriginal);
        await aplicarAjustesDeRegistros(tx, ctx, hoje, plano.registros, registros, destinos);
        const apagados: string[] = [];
        if (plano.originalFicouVazia) {
          await apagarItem(tx, id);
          apagados.push(id);
        }
        const criados = [destinos.intermediaria, destinos.nova].filter((x): x is string => x !== null);
        return {
          changed: true,
          item: plano.originalFicouVazia ? null : itemParaApi(await lerItem(tx, id)),
          createdItems: await Promise.all(criados.map(async (c) => itemParaApi(await lerItem(tx, c)))),
          deletedItemIds: apagados,
          discardedExceptions: descartadasParaApi(plano.excecoesDescartadas),
        };
      }
    }
  });
}

/* ----------------------------------------------------------------- excluir */

/**
 * `DELETE /items/:id`: "esta" cancela a ocorrência; "seguintes" encerra a série na
 * véspera; "todas" (ou item único) apaga o item — os pontos já ganhos ficam no histórico.
 * Ocorrências registradas que saem desfazem os pontos (respeitando o dia congelado).
 */
export async function excluirItem(
  ctx: ContextoDoUsuario,
  id: string,
  pedido: DeleteItemQuery,
): Promise<DeleteItemResponse> {
  return emTransacao(async (tx) => {
    const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
    const linha = await itemDoUsuario(tx, ctx, id);
    const registros = await registrosDoItem(tx, id);
    const plano = planejarExclusao(
      itemDoBanco(linha),
      linha.excecoes.map(excecaoDoBanco),
      registros.map((r) => ({ dataOcorrencia: deData(r.dataOcorrencia), resultado: r.resultado })),
      {
        escopo: ESCOPO_DA_API[pedido.scope],
        ...(pedido.occurrenceDate !== undefined ? { dataOcorrencia: pedido.occurrenceDate } : {}),
      },
    );
    const destinos: Record<SerieDestino, string | null> = { mesma: id, intermediaria: null, nova: null };

    switch (plano.acao) {
      case "excluirItem":
        await apagarItem(tx, id);
        return { itemId: id, itemDeleted: true };
      case "cancelarOcorrencia":
        await aplicarAjustesDeRegistros(tx, ctx, hoje, plano.registros, registros, destinos);
        await trocarExcecoes(tx, id, [], [plano.excecao]);
        return { itemId: id, itemDeleted: false };
      case "encerrarSerie":
        await aplicarAjustesDeRegistros(tx, ctx, hoje, plano.registros, registros, destinos);
        await atualizarColunas(tx, plano.item);
        await trocarExcecoes(tx, id, plano.excecoesRemovidas, []);
        return { itemId: id, itemDeleted: false };
    }
  });
}

/* ---------------------------------------------------------------- converter */

/** `POST /items/:id/convert`: evento ↔ atividade, a série toda (`planejarConversao`). */
export async function converterItem(
  ctx: ContextoDoUsuario,
  id: string,
  entrada: ConvertItemRequest,
): Promise<Item> {
  return emTransacao(async (tx) => {
    const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
    const linha = await itemDoUsuario(tx, ctx, id);
    const registros = await registrosDoItem(tx, id);
    const plano = planejarConversao(
      itemDoBanco(linha),
      linha.excecoes.map(excecaoDoBanco),
      registros.map((r) => ({ dataOcorrencia: deData(r.dataOcorrencia), resultado: r.resultado })),
      TIPO_DA_API[entrada.to],
      entrada.durationMinutes !== undefined ? { duracaoMinutos: entrada.durationMinutes } : {},
    );
    await atualizarColunas(tx, plano.item);
    for (const e of plano.excecoesAlteradas) {
      await tx.excecaoDeOcorrencia.update({
        where: { itemId_dataOriginal: { itemId: id, dataOriginal: paraData(e.dataOriginal) } },
        data: colunasDaExcecao(e),
      });
    }
    const porData = new Map(registros.map((r) => [deData(r.dataOcorrencia), r]));
    for (const r of plano.registros) {
      const atual = porData.get(r.dataOcorrencia)!;
      if (r.resultado === null) await removerRegistro(tx, atual, hoje, ctx.agora);
      else await tx.registroDeOcorrencia.update({ where: { id: atual.id }, data: { resultado: r.resultado } });
    }
    return itemParaApi(await lerItem(tx, id));
  });
}

/* ----------------------------------------------------------------- vínculos */

/**
 * `PUT /items/:id/links/:habitId`: liga o item (a série toda) a um hábito, ou troca a
 * dificuldade. Vale para os próximos registros; pontos já ganhos ficam como foram.
 */
export async function vincularHabito(
  ctx: ContextoDoUsuario,
  itemId: string,
  habitoId: string,
  dificuldade: Difficulty,
): Promise<Item> {
  return emTransacao(async (tx) => {
    await itemDoUsuario(tx, ctx, itemId);
    const existente = await tx.vinculo.findUnique({ where: { itemId_habitoId: { itemId, habitoId } } });
    // Trocar a dificuldade de um vínculo que já existe vale mesmo com o hábito arquivado.
    if (!existente) await exigirHabitosParaVinculo(tx, ctx, [habitoId]);
    await tx.vinculo.upsert({
      where: { itemId_habitoId: { itemId, habitoId } },
      create: { itemId, habitoId, dificuldade: DIFICULDADE_DA_API[dificuldade] },
      update: { dificuldade: DIFICULDADE_DA_API[dificuldade] },
    });
    return itemParaApi(await lerItem(tx, itemId));
  });
}

/** `DELETE /items/:id/links/:habitId`: desvincula; pontos já ganhos ficam. */
export async function desvincularHabito(ctx: ContextoDoUsuario, itemId: string, habitoId: string): Promise<Item> {
  return emTransacao(async (tx) => {
    await itemDoUsuario(tx, ctx, itemId);
    const { count } = await tx.vinculo.deleteMany({ where: { itemId, habitoId } });
    if (count === 0) throw naoEncontrado("Este item não conta para esse hábito.");
    return itemParaApi(await lerItem(tx, itemId));
  });
}
