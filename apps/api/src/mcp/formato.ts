import type { Difficulty, Habit, Item, ItemLink, Occurrence, Recurrence } from "@lifelogs/shared";
import { diaDaSemana } from "../dominio/datas/index.js";
import { SIGLAS_DOS_DIAS } from "./entradas.js";

/**
 * Texto curto das respostas. Só formata o que o domínio devolveu (contratos de
 * `@lifelogs/shared`); nenhuma regra é recalculada aqui. Toda linha de item ou hábito
 * leva os ids que o passo seguinte pede (`itemId=`, `date=`, `habitId=`).
 */

/** `2026-12-03 (qui)`. */
export const dia = (data: string): string => `${data} (${SIGLAS_DOS_DIAS[diaDaSemana(data)]})`;

/** Ordem de leitura da semana: seg a dom. */
const ORDEM_DA_SEMANA = [1, 2, 3, 4, 5, 6, 0];

export function diasAtivos(dias: readonly number[]): string {
  if (dias.length === 7) return "todos os dias";
  return ORDEM_DA_SEMANA.filter((d) => dias.includes(d))
    .map((d) => SIGLAS_DOS_DIAS[d])
    .join(", ");
}

const DIFICULDADE: Record<Difficulty, string> = { easy: "fácil", medium: "média", hard: "difícil" };

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
export const pts = (n: number) => plural(n, "pt", "pts");
export const dias = (n: number) => plural(n, "dia", "dias");

export const tipoDoItem = (tipo: "event" | "activity") => (tipo === "event" ? "evento" : "atividade");

export function vinculos(links: readonly ItemLink[]): string {
  if (links.length === 0) return "nenhum hábito";
  return links
    .map(
      (l) =>
        `${l.habitName} [habitId=${l.habitId}] (${DIFICULDADE[l.difficulty]}, ${pts(l.points)})` +
        (l.habitArchived ? " arquivado" : ""),
    )
    .join("; ");
}

export function recorrencia(r: Recurrence | null): string {
  if (r === null) return "não repete";
  const n = r.interval;
  let texto: string;
  switch (r.frequency) {
    case "daily":
      texto = n === 1 ? "todo dia" : `a cada ${n} dias`;
      break;
    case "weekly":
      texto = `${n === 1 ? "toda semana" : `a cada ${n} semanas`}: ${diasAtivos(r.weekdays)}`;
      break;
    case "monthlyDay":
      texto = `${n === 1 ? "todo mês" : `a cada ${n} meses`} no dia ${r.monthDay}`;
      break;
    case "monthlyWeek": {
      const qual = r.weekOfMonth === -1 ? "última" : `${r.weekOfMonth}ª`;
      texto = `${n === 1 ? "todo mês" : `a cada ${n} meses`} na ${qual} ${SIGLAS_DOS_DIAS[r.weekday]}`;
      break;
    }
  }
  if (r.end.type === "until") texto += `, até ${r.end.date}`;
  if (r.end.type === "count") texto += `, ${r.end.count} vezes`;
  return texto;
}

/** `HH:MM` + minutos, na volta do relógio (só para mostrar o fim de um evento). */
function somarMinutos(hora: string, minutos: number): string {
  const [h, m] = hora.split(":").map(Number) as [number, number];
  const total = (((h * 60 + m + minutos) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function horarioDoItem(i: Item): string {
  if (i.startTime === null) {
    if (i.type === "activity") return "sem hora";
    return i.durationDays > 1 ? `dia inteiro (${dias(i.durationDays)})` : "dia inteiro";
  }
  if (i.type === "activity" || i.durationMinutes === null) return i.startTime;
  return `${i.startTime}–${somarMinutos(i.startTime, i.durationMinutes)}`;
}

/** `lembrete 10 min antes` · `lembrete na hora`; nulo sem lembrete. */
export function lembrete(minutos: number | null): string | null {
  if (minutos === null) return null;
  return minutos === 0 ? "lembrete na hora" : `lembrete ${minutos} min antes`;
}

const comLembrete = (minutos: number | null): string => {
  const texto = lembrete(minutos);
  return texto ? ` · ${texto}` : "";
};

/** Uma linha do item (a série inteira). */
export function linhaDoItem(i: Item): string {
  return (
    `${tipoDoItem(i.type)} "${i.title}" · itemId=${i.id} · ${i.recurrence ? "começa" : "em"} ${dia(i.date)} · ` +
    `${horarioDoItem(i)}${comLembrete(i.reminderMinutesBefore)} · ${recorrencia(i.recurrence)} · ` +
    `hábitos: ${vinculos(i.links)}` +
    (i.createdByAi ? " · criado por IA" : "")
  );
}

function horarioDaOcorrencia(o: Occurrence): string {
  if (o.allDay) return o.durationDays > 1 ? `dia inteiro (até ${o.lastDay})` : "dia inteiro";
  if (o.startTime === null) return "sem hora";
  if (o.type === "activity" || o.endTime === null) return o.startTime;
  return `${o.startTime}–${o.endTime}`;
}

export function statusDaOcorrencia(o: Occurrence): string {
  switch (o.status) {
    case "pending":
      return "pendente";
    case "done":
      return "feito";
    case "went":
      return "feito (fui)";
    case "missed":
      return o.type === "event" ? "faltou (não fui)" : "faltou";
    case "noRecord":
      return "sem registro";
  }
}

/** Uma linha da ocorrência, com o que check_in/complete_activity/update_item pedem. */
export function linhaDaOcorrencia(o: Occurrence): string {
  const movida = o.moved ? ` (movida para ${dia(o.date)})` : "";
  return (
    `- ${horarioDaOcorrencia(o)} · ${tipoDoItem(o.type)} "${o.title}" · ${statusDaOcorrencia(o)}` +
    (o.recordedByAi ? " por IA" : "") +
    ` · itemId=${o.itemId} · date=${o.originalDate}${movida}` +
    comLembrete(o.reminderMinutesBefore) +
    (o.recurring ? ` · série (${recorrencia(o.recurrence)})` : "") +
    ` · hábitos: ${vinculos(o.links)}` +
    (o.createdByAi ? " · criado por IA" : "")
  );
}

/** Uma linha do hábito: hoje x/meta, ofensiva, configuração. */
export function linhaDoHabito(h: Habit): string {
  const t = h.today;
  const hoje =
    `hoje ${t.points}/${t.goal} pts` +
    (t.extraPoints > 0 ? ` (+${t.extraPoints} extras no histórico)` : "") +
    (t.metGoal ? ", meta batida" : "") +
    (t.restDay ? ", folga hoje" : "");
  const ofensiva =
    `ofensiva ${dias(h.streak.days)}` +
    (h.streak.keptToday ? " (mantida hoje)" : h.streak.atRisk ? " (em risco: falta 1 registro hoje)" : "");
  return (
    `- ${h.name} · habitId=${h.id} · ${hoje} · ${ofensiva} · meta ${h.dailyGoal}/dia · ` +
    `dias ativos: ${diasAtivos(h.activeWeekdays)}` +
    (h.archived ? " · arquivado" : "") +
    (h.createdByAi ? " · criado por IA" : "")
  );
}

/** `12:34` no fuso do usuário. */
export function horaLocal(instante: Date | string, fuso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: fuso,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instante));
}

/** Resposta de registrar/desfazer uma ocorrência: o que ficou, os pontos e os hábitos. */
export function textoDoRegistro(
  acao: string,
  r: { occurrence: Occurrence; habits: readonly Habit[] },
  proximo: string,
): string {
  const o = r.occurrence;
  return [
    `${acao}: ${tipoDoItem(o.type)} "${o.title}" · itemId=${o.itemId} · date=${o.originalDate}` +
      (o.moved ? ` (em ${dia(o.date)})` : ` ${dia(o.date).slice(11)}`) +
      ` · status agora: ${statusDaOcorrencia(o)}` +
      (o.recorded && o.recordedByAi ? " (registrado por IA)" : ""),
    ...(r.habits.length ? ["Hábitos do item:", ...r.habits.map(linhaDoHabito)] : ["O item não conta para nenhum hábito."]),
    proximo,
  ].join("\n");
}
