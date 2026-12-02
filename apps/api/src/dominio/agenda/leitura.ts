import type { AgendaMonthResponse, DayResponse, MonthMarker, TodayResponse } from "@lifelogs/shared";
import { prisma } from "../../lib/prisma.js";
import type { ContextoDoUsuario } from "../conta/contexto.js";
import { type DataCivil, somarDias } from "../datas/index.js";
import { diasDoMes, mesDe } from "../habitos/calendario.js";
import { calendarioGeral, ofensivaAtual } from "../habitos/ofensiva.js";
import { hojeDoUsuario } from "../habitos/pontuacao.js";
import { carregarHabitos, ordenarHabitos, resumoDoHabito } from "../habitos/repositorio.js";
import { ocorrenciaParaApi } from "./api.js";
import { type OcorrenciaLida, ocorrenciasNaJanela } from "./repositorio.js";
import { statusDaOcorrencia } from "./status.js";

/**
 * Leituras da agenda: Hoje, um dia e os marcadores do mês. `hoje` é calculado uma vez,
 * no fuso da conta, e decide o que é passado (faltou / sem registro) e o que é pendente.
 */

const toca = (o: OcorrenciaLida, dia: DataCivil) => o.ocorrencia.data <= dia && o.ocorrencia.ultimoDia >= dia;

/** `GET /today`: itens de hoje, hábitos, resumo do dia e o card "Fechar ontem". */
export async function agendaDeHoje(ctx: ContextoDoUsuario): Promise<TodayResponse> {
  const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
  const ontem = somarDias(hoje, -1);
  const [ocorrencias, habitos] = await Promise.all([
    ocorrenciasNaJanela(prisma, ctx, ontem, hoje),
    carregarHabitos(prisma, ctx.usuarioId, ctx.fuso),
  ]);

  // Ontem: só o que já acabou (o que segue até hoje ainda está pendente).
  let pendingCheckIns = 0;
  let missed = 0;
  for (const o of ocorrencias) {
    if (!toca(o, ontem) || o.ocorrencia.ultimoDia >= hoje) continue;
    const status = statusDaOcorrencia(o.ocorrencia, o.registro, hoje);
    if (status === "semRegistro") pendingCheckIns++;
    else if (status === "faltou") missed++;
  }

  const ativos = ordenarHabitos(
    habitos.filter((h) => h.linha.arquivadoEm === null),
    hoje,
  ).map((h) => resumoDoHabito(h, hoje));
  const deHoje = ativos.filter((h) => !h.today.restDay);
  const somaMetas = deHoje.reduce((s, h) => s + h.today.goal, 0);
  const somaPontos = deHoje.reduce((s, h) => s + Math.min(h.today.points, h.today.goal), 0);

  // A ofensiva geral considera todos os hábitos, inclusive os arquivados (versão vigente).
  const geral = calendarioGeral(habitos.map((h) => h.paraOfensiva));
  const atual = ofensivaAtual(geral, hoje);
  const dHoje = geral.dia(hoje);

  return {
    date: hoje,
    timezone: ctx.fuso,
    now: ctx.agora.toISOString(),
    items: ocorrencias.filter((o) => toca(o, hoje)).map((o) => ocorrenciaParaApi(o.ocorrencia, o.linha, o.registro, hoje)),
    habits: ativos,
    summary: {
      progress: somaMetas === 0 ? 0 : somaPontos / somaMetas,
      activeHabits: deHoje.length,
      habitsKept: deHoje.filter((h) => h.today.keptToday).length,
      habitsMetGoal: deHoje.filter((h) => h.today.metGoal).length,
      restDay: ativos.length > 0 && deHoje.length === 0,
      streak: { days: atual.dias, keptToday: atual.hojeFeito, atRisk: atual.emRisco },
      metGoalToday: dHoje.manteve && dHoje.bateuMeta,
      yesterday: { date: ontem, pendingCheckIns, missed },
    },
  };
}

/** `GET /agenda/day?date=`: as ocorrências que tocam o dia, passado ou futuro. */
export async function agendaDoDia(ctx: ContextoDoUsuario, data: DataCivil): Promise<DayResponse> {
  const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
  const ocorrencias = await ocorrenciasNaJanela(prisma, ctx, data, data);
  return {
    date: data,
    today: hoje,
    items: ocorrencias.map((o) => ocorrenciaParaApi(o.ocorrencia, o.linha, o.registro, hoje)),
    total: ocorrencias.length,
    resolved: ocorrencias.filter((o) => o.registro !== null).length,
  };
}

/** Peso de cada status no marcador do passado: faltou > sem registro > feito. */
const PESO: Record<MonthMarker, number> = {
  none: -1,
  hasItems: 0,
  done: 1,
  noRecord: 2,
  missed: 3,
};

/**
 * `GET /agenda/month?month=`: um marcador por dia (CalendarioMes). Dia passado: o pior
 * status entre os itens que tocam o dia; hoje e futuro: `hasItems`.
 */
export async function agendaDoMes(ctx: ContextoDoUsuario, mes?: string): Promise<AgendaMonthResponse> {
  const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
  const alvo = mes ?? mesDe(hoje);
  const dias = diasDoMes(alvo);
  const ocorrencias = await ocorrenciasNaJanela(prisma, ctx, dias[0]!, dias.at(-1)!);
  return {
    month: alvo,
    today: hoje,
    days: dias.map((dia) => {
      const doDia = ocorrencias.filter((o) => toca(o, dia));
      let marker: MonthMarker = "none";
      for (const o of doDia) {
        let m: MonthMarker = "hasItems";
        if (dia < hoje) {
          const s = statusDaOcorrencia(o.ocorrencia, o.registro, hoje);
          if (s === "faltou" || s === "naoFui") m = "missed";
          else if (s === "semRegistro") m = "noRecord";
          else if (s === "concluida" || s === "fui") m = "done";
        }
        if (PESO[m] > PESO[marker]) marker = m;
      }
      return { date: dia, marker, count: doDia.length };
    }),
  };
}
