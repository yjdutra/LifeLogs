import {
  type CreateEntryRequest,
  type CreateHabitRequest,
  type Difficulty,
  type Entry,
  type EntryResponse,
  type Habit,
  type HabitDetailResponse,
  type HabitHistoryResponse,
  type HabitListResponse,
  MAX_DIAS_DO_HISTORICO,
  type StreakCalendarResponse,
  type UpdateEntryRequest,
  type UpdateHabitRequest,
} from "@lifelogs/shared";
import { naoEncontrado, regraViolada } from "../../lib/erros.js";
import { prisma } from "../../lib/prisma.js";
import { deData, emTransacao, paraData, travar, type Tx } from "../banco/index.js";
import type { ContextoDoUsuario } from "../conta/contexto.js";
import { type DataCivil, dataLocal, diaDaSemana, diasEntre, somarDias } from "../datas/index.js";
import { calendarioDoMes, estadoNaApi, mesDe, semanaNaApi } from "./calendario.js";
import {
  type Calendario,
  calendarioDoHabito,
  calendarioGeral,
  type HabitoParaOfensiva,
  maiorOfensiva,
  melhorSemana,
  ofensivaAtual,
  planejarVersaoDoHabito,
  type PlanoDeVersao,
  sequenciaAtual,
  versaoInicial,
  versaoVigente,
  type VersaoDoHabito,
} from "./ofensiva.js";
import {
  type Dificuldade,
  hojeDoUsuario,
  META_DIARIA_PADRAO,
  planejarAvulso,
  planejarDesfazerPontos,
  problemasDoHabito,
  progressoDoDia,
  somarPontosPorDia,
} from "./pontuacao.js";

/**
 * Camada de banco dos hábitos: lê e grava aplicando as regras puras de pontuacao.ts e
 * ofensiva.ts. Fachadas (REST e MCP) chamam estas funções com o contexto do usuário e
 * recebem a forma da API (`@lifelogs/shared`). Todo acesso filtra por `usuarioId`.
 */

export const DIFICULDADE_DA_API: Record<Difficulty, Dificuldade> = {
  easy: "facil",
  medium: "media",
  hard: "dificil",
};
export const DIFICULDADE_PARA_API: Record<Dificuldade, Difficulty> = {
  facil: "easy",
  media: "medium",
  dificil: "hard",
};

const TODOS_OS_DIAS = [0, 1, 2, 3, 4, 5, 6];

/** Cliente de leitura: o próprio prisma ou uma transação. */
type Leitor = Tx;

const linhaDoHabito = {
  include: { versoes: true },
} as const;

type LinhaDoHabito = Awaited<ReturnType<typeof prisma.habito.findFirstOrThrow<typeof linhaDoHabito>>>;

/** Um hábito com tudo que a gamificação precisa. */
export interface HabitoCarregado {
  linha: LinhaDoHabito;
  versoes: VersaoDoHabito[];
  paraOfensiva: HabitoParaOfensiva;
  cal: Calendario;
  /** Pontos do histórico (não desfeitos) por dia. */
  historico: ReadonlyMap<DataCivil, number>;
}

const versaoDoBanco = (v: LinhaDoHabito["versoes"][number]): VersaoDoHabito => ({
  vigenteDesde: deData(v.vigenteDesde),
  metaDiaria: v.metaDiaria,
  diasAtivos: v.diasAtivos,
  arquivado: v.arquivado,
});

/**
 * Os hábitos do usuário (todos, ou só `ids`) com versões e pontos. Lê todas as linhas
 * de pontos, inclusive as desfeitas: o histórico ignora as desfeitas, a ofensiva não.
 */
export async function carregarHabitos(
  db: Leitor,
  usuarioId: string,
  fuso: string,
  ids?: readonly string[],
): Promise<HabitoCarregado[]> {
  const filtro = ids ? { id: { in: [...ids] } } : {};
  const [linhas, pontos] = await Promise.all([
    db.habito.findMany({
      where: { usuarioId, ...filtro },
      ...linhaDoHabito,
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    }),
    db.registroDePontos.findMany({
      where: { usuarioId, ...(ids ? { habitoId: { in: [...ids] } } : {}) },
      select: { habitoId: true, data: true, pontos: true, contaParaOfensiva: true, desfeitoEm: true },
    }),
  ]);
  const registros = pontos.map((p) => ({
    habitoId: p.habitoId,
    data: deData(p.data),
    pontos: p.pontos,
    contaParaOfensiva: p.contaParaOfensiva,
    desfeito: p.desfeitoEm !== null,
  }));
  const ofensiva = somarPontosPorDia(registros, "ofensiva");
  const historico = somarPontosPorDia(registros, "historico");

  return linhas.map((linha) => {
    const versoes = linha.versoes.map(versaoDoBanco);
    const paraOfensiva: HabitoParaOfensiva = {
      criadoEm: dataLocal(linha.criadoEm, fuso),
      versoes,
      pontosPorDia: ofensiva.get(linha.id) ?? new Map(),
    };
    return {
      linha,
      versoes,
      paraOfensiva,
      cal: calendarioDoHabito(paraOfensiva),
      historico: historico.get(linha.id) ?? new Map(),
    };
  });
}

/** Hoje é folga do hábito (fora dos dias ativos da versão vigente)? */
function folgaHoje(h: HabitoCarregado, hoje: DataCivil): boolean {
  return !versaoVigente(h.versoes, hoje).diasAtivos.includes(diaDaSemana(hoje));
}

/** O hábito na forma da API, com o dia de hoje, a ofensiva e a semana. */
export function resumoDoHabito(h: HabitoCarregado, hoje: DataCivil): Habit {
  const versao = versaoVigente(h.versoes, hoje);
  const pontos = h.historico.get(hoje) ?? 0;
  const progresso = progressoDoDia(pontos, versao.metaDiaria);
  const dHoje = h.cal.dia(hoje);
  const atual = ofensivaAtual(h.cal, hoje);
  return {
    id: h.linha.id,
    name: h.linha.nome,
    icon: h.linha.icone,
    color: h.linha.cor,
    dailyGoal: h.linha.metaDiaria,
    activeWeekdays: [...h.linha.diasAtivos].sort((a, b) => a - b),
    archived: h.linha.arquivadoEm !== null,
    archivedAt: h.linha.arquivadoEm?.toISOString() ?? null,
    createdByAi: h.linha.criadoPorIa,
    createdAt: h.linha.criadoEm.toISOString(),
    today: {
      date: hoje,
      points: pontos,
      goal: progresso.meta,
      progress: progresso.progresso,
      extraPoints: Math.max(0, pontos - progresso.meta),
      keptToday: dHoje.manteve,
      metGoal: progresso.metaBatida,
      restDay: folgaHoje(h, hoje),
    },
    streak: { days: atual.dias, keptToday: atual.hojeFeito, atRisk: atual.emRisco },
    week: semanaNaApi(h.cal, hoje),
  };
}

/** Ativos hoje primeiro, depois os de folga; dentro de cada grupo, por criação (interface §3.4). */
export function ordenarHabitos(lista: readonly HabitoCarregado[], hoje: DataCivil): HabitoCarregado[] {
  return [...lista].sort(
    (a, b) =>
      Number(folgaHoje(a, hoje)) - Number(folgaHoje(b, hoje)) ||
      a.linha.criadoEm.getTime() - b.linha.criadoEm.getTime() ||
      a.linha.id.localeCompare(b.linha.id),
  );
}

async function carregarUm(db: Leitor, ctx: ContextoDoUsuario, id: string): Promise<HabitoCarregado> {
  const [h] = await carregarHabitos(db, ctx.usuarioId, ctx.fuso, [id]);
  if (!h) throw naoEncontrado("Hábito não encontrado.");
  return h;
}

/** Os resumos de alguns hábitos (resposta do registro de ocorrência). */
export async function resumosDosHabitos(
  db: Leitor,
  ctx: ContextoDoUsuario,
  ids: readonly string[],
  hoje: DataCivil,
): Promise<Habit[]> {
  if (ids.length === 0) return [];
  const lista = await carregarHabitos(db, ctx.usuarioId, ctx.fuso, ids);
  return ordenarHabitos(lista, hoje).map((h) => resumoDoHabito(h, hoje));
}

/* ---------------------------------------------------------------- leitura */

export async function listarHabitos(
  ctx: ContextoDoUsuario,
  status: "active" | "archived" | "all" = "active",
): Promise<HabitListResponse> {
  const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
  const todos = await carregarHabitos(prisma, ctx.usuarioId, ctx.fuso);
  const arquivado = (h: HabitoCarregado) => h.linha.arquivadoEm !== null;
  const escolhidos = todos.filter((h) =>
    status === "all" ? true : status === "archived" ? arquivado(h) : !arquivado(h),
  );
  return {
    habits: ordenarHabitos(escolhidos, hoje).map((h) => resumoDoHabito(h, hoje)),
    archivedCount: todos.filter(arquivado).length,
  };
}

export async function detalharHabito(ctx: ContextoDoUsuario, id: string): Promise<HabitDetailResponse> {
  const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
  const h = await carregarUm(prisma, ctx, id);
  const vinculos = await prisma.vinculo.findMany({
    where: { habitoId: id, item: { usuarioId: ctx.usuarioId } },
    include: { item: { select: { id: true, titulo: true, tipo: true, frequencia: true } } },
    orderBy: { criadoEm: "asc" },
  });
  return {
    habit: resumoDoHabito(h, hoje),
    links: vinculos.map((v) => ({
      itemId: v.item.id,
      title: v.item.titulo,
      type: v.item.tipo === "evento" ? "event" : "activity",
      recurring: v.item.frequencia !== "unica",
      difficulty: DIFICULDADE_PARA_API[v.dificuldade],
    })),
  };
}

/** `GET /habits/:id/calendar`. */
export async function calendarioDoHabitoNoMes(
  ctx: ContextoDoUsuario,
  id: string,
  mes?: string,
): Promise<StreakCalendarResponse> {
  const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
  const h = await carregarUm(prisma, ctx, id);
  const corpo = calendarioDoMes(h.cal, mes ?? mesDe(hoje), hoje, (d) => h.historico.get(d) ?? 0);
  return { scope: "habit", habitId: id, ...corpo };
}

/**
 * `GET /streak`: ofensiva geral. Entram TODOS os hábitos, inclusive os arquivados: cada
 * dia usa a versão vigente de cada um (o arquivado conta até o dia do arquivamento).
 */
export async function ofensivaGeralNoMes(ctx: ContextoDoUsuario, mes?: string): Promise<StreakCalendarResponse> {
  const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
  const todos = await carregarHabitos(prisma, ctx.usuarioId, ctx.fuso);
  const cal = calendarioGeral(todos.map((h) => h.paraOfensiva));
  return { scope: "general", habitId: null, ...calendarioDoMes(cal, mes ?? mesDe(hoje), hoje, null) };
}

/**
 * Histórico de um período (MCP `get_habit_history`): por dia, pontos, estado, ofensiva
 * mantida e meta batida; totais do período; ofensiva atual e recordes de toda a história.
 * Com `habitoId`, o hábito (meta vigente em cada dia); sem, o geral (pontos somados, dia
 * mantido com 1 registro em qualquer hábito ativo, meta = todos os ativos bateram).
 */
export async function historicoDosHabitos(
  ctx: ContextoDoUsuario,
  pedido: { habitoId?: string | undefined; de: DataCivil; ate: DataCivil },
): Promise<HabitHistoryResponse> {
  const { habitoId, de, ate } = pedido;
  if (ate < de) throw regraViolada("O fim do período vem antes do início.");
  const total = diasEntre(de, ate) + 1;
  if (total > MAX_DIAS_DO_HISTORICO) {
    throw regraViolada(`Período de ${total} dias: o máximo é ${MAX_DIAS_DO_HISTORICO}.`);
  }
  const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
  const todos = habitoId
    ? [await carregarUm(prisma, ctx, habitoId)]
    : await carregarHabitos(prisma, ctx.usuarioId, ctx.fuso);
  const um = habitoId ? todos[0]! : null;
  const cal = um ? um.cal : calendarioGeral(todos.map((h) => h.paraOfensiva));
  const pontosDoDia = (d: DataCivil) => todos.reduce((s, h) => s + (h.historico.get(d) ?? 0), 0);

  const dias = Array.from({ length: total }, (_, i) => {
    const date = somarDias(de, i);
    const d = cal.dia(date);
    const passouOuHoje = date <= hoje;
    return {
      date,
      state: estadoNaApi(cal, date, hoje),
      points: pontosDoDia(date),
      goal: um ? versaoVigente(um.versoes, date).metaDiaria : null,
      kept: passouOuHoje && d.manteve,
      metGoal: passouOuHoje && d.manteve && d.bateuMeta,
    };
  });
  const atual = ofensivaAtual(cal, hoje);
  const sequencia = sequenciaAtual(cal, hoje);
  const recorde = maiorOfensiva(cal, hoje);
  const melhor = melhorSemana(cal, hoje);
  return {
    scope: um ? "habit" : "general",
    habitId: um ? um.linha.id : null,
    habitName: um ? um.linha.nome : null,
    from: de,
    to: ate,
    today: hoje,
    timezone: ctx.fuso,
    days: dias,
    totals: {
      points: dias.reduce((s, d) => s + d.points, 0),
      daysKept: dias.filter((d) => d.kept).length,
      daysWithGoal: dias.filter((d) => d.metGoal).length,
    },
    currentStreak: {
      days: atual.dias,
      keptToday: atual.hojeFeito,
      atRisk: atual.emRisco,
      start: sequencia?.inicio ?? null,
      end: sequencia?.fim ?? null,
    },
    records: {
      longestStreak: recorde ? { days: recorde.dias, start: recorde.inicio, end: recorde.fim } : null,
      bestWeek: melhor
        ? { weekStart: melhor.segunda, activeDays: melhor.diasAtivos, daysWithGoal: melhor.diasComMeta }
        : null,
    },
  };
}

/* ---------------------------------------------------------------- escrita */

/** Grava o plano de versão e alinha a configuração atual em `habitos`. */
async function aplicarVersao(tx: Tx, habitoId: string, plano: PlanoDeVersao, agora: Date): Promise<void> {
  if (plano.acao === "gravar") {
    const v = plano.versao;
    const dados = { metaDiaria: v.metaDiaria, diasAtivos: [...v.diasAtivos], arquivado: v.arquivado };
    await tx.versaoDoHabito.upsert({
      where: { habitoId_vigenteDesde: { habitoId, vigenteDesde: paraData(v.vigenteDesde) } },
      create: { habitoId, vigenteDesde: paraData(v.vigenteDesde), criadoEm: agora, ...dados },
      update: dados,
    });
  } else if (plano.acao === "remover") {
    await tx.versaoDoHabito.delete({
      where: { habitoId_vigenteDesde: { habitoId, vigenteDesde: paraData(plano.vigenteDesde) } },
    });
  }
  if (plano.acao === "nada") return;
  // A configuração atual é a da última versão.
  const ultima = await tx.versaoDoHabito.findFirstOrThrow({
    where: { habitoId },
    orderBy: { vigenteDesde: "desc" },
  });
  const atual = await tx.habito.findUniqueOrThrow({ where: { id: habitoId }, select: { arquivadoEm: true } });
  await tx.habito.update({
    where: { id: habitoId },
    data: {
      metaDiaria: ultima.metaDiaria,
      diasAtivos: ultima.diasAtivos,
      arquivadoEm: ultima.arquivado ? (atual.arquivadoEm ?? agora) : null,
    },
  });
}

/** Hábito do usuário, travado para a transação. 404 se não for dele. */
async function habitoDoUsuario(tx: Tx, ctx: ContextoDoUsuario, id: string) {
  // Trava antes de ler: o plano sai do estado depois de qualquer pedido concorrente.
  await travar(tx, "habitos", id);
  const h = await tx.habito.findFirst({ where: { id, usuarioId: ctx.usuarioId }, include: { versoes: true } });
  if (!h) throw naoEncontrado("Hábito não encontrado.");
  return h;
}

/** Cria o hábito com a versão inicial (vigente desde hoje). */
export async function criarHabito(ctx: ContextoDoUsuario, entrada: CreateHabitRequest): Promise<Habit> {
  const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
  const config = {
    nome: entrada.name.trim(),
    diasAtivos: entrada.activeWeekdays ?? TODOS_OS_DIAS,
    metaDiaria: entrada.dailyGoal ?? META_DIARIA_PADRAO,
  };
  const problemas = problemasDoHabito(config);
  if (problemas.length > 0) throw regraViolada(problemas.join(" "));
  const versao = versaoInicial(config, hoje);
  return emTransacao(async (tx) => {
    const criado = await tx.habito.create({
      data: {
        usuarioId: ctx.usuarioId,
        nome: config.nome,
        icone: entrada.icon ?? null,
        cor: entrada.color ?? null,
        metaDiaria: versao.metaDiaria,
        diasAtivos: [...versao.diasAtivos],
        criadoPorIa: ctx.porIa,
        criadoEm: ctx.agora,
        versoes: {
          create: {
            vigenteDesde: paraData(versao.vigenteDesde),
            metaDiaria: versao.metaDiaria,
            diasAtivos: [...versao.diasAtivos],
            arquivado: false,
            criadoEm: ctx.agora,
          },
        },
      },
    });
    return resumoDoHabito(await carregarUm(tx, ctx, criado.id), hoje);
  });
}

/** Nome, ícone e cor mudam direto; meta e dias ativos valem de hoje em diante (versão). */
export async function editarHabito(
  ctx: ContextoDoUsuario,
  id: string,
  entrada: UpdateHabitRequest,
): Promise<Habit> {
  return emTransacao(async (tx) => {
    const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
    const h = await habitoDoUsuario(tx, ctx, id);
    const nome = entrada.name?.trim() ?? h.nome;
    const problemas = problemasDoHabito({
      nome,
      diasAtivos: entrada.activeWeekdays ?? h.diasAtivos,
      metaDiaria: entrada.dailyGoal ?? h.metaDiaria,
    });
    if (problemas.length > 0) throw regraViolada(problemas.join(" "));

    const plano = planejarVersaoDoHabito(
      h.versoes.map(versaoDoBanco),
      {
        ...(entrada.dailyGoal !== undefined ? { metaDiaria: entrada.dailyGoal } : {}),
        ...(entrada.activeWeekdays !== undefined ? { diasAtivos: entrada.activeWeekdays } : {}),
      },
      hoje,
    );
    await tx.habito.update({
      where: { id },
      data: {
        nome,
        ...(entrada.icon !== undefined ? { icone: entrada.icon } : {}),
        ...(entrada.color !== undefined ? { cor: entrada.color } : {}),
      },
    });
    await aplicarVersao(tx, id, plano, ctx.agora);
    return resumoDoHabito(await carregarUm(tx, ctx, id), hoje);
  });
}

/**
 * Arquivar vale de hoje em diante: hoje o hábito só conta se teve registro, depois é
 * neutro. Desarquivar não reescreve o período arquivado. Os dois no mesmo dia = nunca
 * arquivado.
 */
export async function arquivarHabito(ctx: ContextoDoUsuario, id: string, arquivado: boolean): Promise<Habit> {
  return emTransacao(async (tx) => {
    const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
    const h = await habitoDoUsuario(tx, ctx, id);
    const plano = planejarVersaoDoHabito(h.versoes.map(versaoDoBanco), { arquivado }, hoje);
    await aplicarVersao(tx, id, plano, ctx.agora);
    return resumoDoHabito(await carregarUm(tx, ctx, id), hoje);
  });
}

/* ---------------------------------------------------------- registro avulso */

function entradaParaApi(p: {
  id: string;
  habitoId: string;
  origem: "ocorrencia" | "avulso";
  data: Date;
  dificuldade: Dificuldade;
  pontos: number;
  descricao: string | null;
  contaParaOfensiva: boolean;
  criadoEm: Date;
}): Entry {
  return {
    id: p.id,
    habitId: p.habitoId,
    origin: p.origem === "avulso" ? "quick" : "occurrence",
    date: deData(p.data),
    difficulty: DIFICULDADE_PARA_API[p.dificuldade],
    points: p.pontos,
    description: p.descricao,
    countsForStreak: p.contaParaOfensiva,
    createdAt: p.criadoEm.toISOString(),
  };
}

/** `POST /habits/:id/entries`: hoje ou passado, nunca futuro nem hábito arquivado. */
export async function registrarAvulso(
  ctx: ContextoDoUsuario,
  habitoId: string,
  entrada: CreateEntryRequest,
): Promise<EntryResponse> {
  return emTransacao(async (tx) => {
    const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
    const h = await habitoDoUsuario(tx, ctx, habitoId);
    const novo = planejarAvulso(
      { id: h.id, arquivado: h.arquivadoEm !== null },
      {
        dificuldade: DIFICULDADE_DA_API[entrada.difficulty],
        ...(entrada.date !== undefined ? { data: entrada.date } : {}),
        descricao: entrada.description ?? null,
      },
      hoje,
    );
    const linha = await tx.registroDePontos.create({
      data: {
        usuarioId: ctx.usuarioId,
        habitoId,
        origem: "avulso",
        dificuldade: novo.dificuldade,
        pontos: novo.pontos,
        data: paraData(novo.data),
        descricao: novo.descricao,
        contaParaOfensiva: novo.contaParaOfensiva,
        criadoPorIa: ctx.porIa,
        criadoEm: ctx.agora,
      },
    });
    return { entry: entradaParaApi(linha), habit: resumoDoHabito(await carregarUm(tx, ctx, habitoId), hoje) };
  });
}

async function avulsoDoUsuario(tx: Tx, ctx: ContextoDoUsuario, habitoId: string, entradaId: string) {
  const p = await tx.registroDePontos.findFirst({
    where: { id: entradaId, habitoId, usuarioId: ctx.usuarioId, desfeitoEm: null },
  });
  if (!p) throw naoEncontrado("Registro não encontrado.");
  if (p.origem !== "avulso") {
    throw regraViolada("Pontos de um item da agenda se desfazem pelo registro do item.");
  }
  return p;
}

/** "Adicionar descrição" depois do toque. */
export async function editarAvulso(
  ctx: ContextoDoUsuario,
  habitoId: string,
  entradaId: string,
  entrada: UpdateEntryRequest,
): Promise<EntryResponse> {
  return emTransacao(async (tx) => {
    const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
    await habitoDoUsuario(tx, ctx, habitoId);
    await avulsoDoUsuario(tx, ctx, habitoId, entradaId);
    const linha = await tx.registroDePontos.update({
      where: { id: entradaId },
      data: { descricao: entrada.description?.trim() || null },
    });
    return { entry: entradaParaApi(linha), habit: resumoDoHabito(await carregarUm(tx, ctx, habitoId), hoje) };
  });
}

/**
 * Desfazer o avulso. Dia ainda aberto (hoje/ontem) ou que nunca contou: apaga. Dia
 * congelado que contava: fica marcado como desfeito (sai do histórico de pontos, a
 * ofensiva daquele dia não muda).
 */
export async function desfazerAvulso(
  ctx: ContextoDoUsuario,
  habitoId: string,
  entradaId: string,
): Promise<{ habit: Habit }> {
  return emTransacao(async (tx) => {
    const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
    await habitoDoUsuario(tx, ctx, habitoId);
    const p = await avulsoDoUsuario(tx, ctx, habitoId, entradaId);
    const [plano] = planejarDesfazerPontos(
      [{ id: p.id, data: deData(p.data), contaParaOfensiva: p.contaParaOfensiva }],
      hoje,
    );
    if (plano?.como === "marcarDesfeito") {
      await tx.registroDePontos.update({ where: { id: p.id }, data: { desfeitoEm: ctx.agora } });
    } else {
      await tx.registroDePontos.delete({ where: { id: p.id } });
    }
    return { habit: resumoDoHabito(await carregarUm(tx, ctx, habitoId), hoje) };
  });
}

/** Desfazer o avulso só pelo id do registro (MCP `undo_habit_log`): acha o hábito e desfaz. */
export async function desfazerAvulsoPorId(
  ctx: ContextoDoUsuario,
  entradaId: string,
): Promise<{ habit: Habit; entry: Entry }> {
  const p = await prisma.registroDePontos.findFirst({
    where: { id: entradaId, usuarioId: ctx.usuarioId, desfeitoEm: null },
  });
  if (!p) throw naoEncontrado("Registro não encontrado.");
  const { habit } = await desfazerAvulso(ctx, p.habitoId, entradaId);
  return { habit, entry: entradaParaApi(p) };
}
