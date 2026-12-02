import type { DataCivil, FimDaSerie, RegraDeRecorrencia, SemanaDoMes } from "@/dados/tipos";
import { diaDaSemana, diaDoMes } from "@/lib/datas";

/**
 * Folha Repetição (§3.10): monta a regra (no formato do domínio) a partir dos atalhos ou do
 * personalizado e escreve o resumo legível. Quem expande as datas é o domínio; aqui só se
 * descreve a escolha. Dias da semana: 0 = domingo … 6 = sábado.
 */

export type Atalho =
  | "nao"
  | "diario"
  | "diasUteis"
  | "semanal"
  | "mensalDia"
  | "mensalSemana"
  | "personalizado";

export type Unidade = "dias" | "semanas" | "meses";

export interface Personalizado {
  intervalo: number;
  unidade: Unidade;
  /** Só em semanas. Não vazio. */
  diasDaSemana: number[];
  /** Só em meses: "no dia 2" ou "na 1ª quarta". */
  mensal: "dia" | "semana";
  fim: FimDaSerie;
}

const DIAS_UTEIS = [1, 2, 3, 4, 5];
const NOMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const CURTOS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** Ordem de exibição: a semana começa na segunda. */
export const ORDEM_DA_SEMANA = [1, 2, 3, 4, 5, 6, 0] as const;

export const INTERVALO_MAXIMO = 99;
export const VEZES_MAXIMO = 999;

/** "1ª" quarta do mês… "5ª". A partir do dia: 1–7 é a 1ª, 8–14 a 2ª etc. */
export function semanaDoMesDe(data: DataCivil): SemanaDoMes {
  return Math.ceil(diaDoMes(data) / 7) as SemanaDoMes;
}

const nunca: FimDaSerie = { tipo: "nunca" };

/** A regra de um atalho, ancorada na data do item. "nao" e "personalizado" não têm regra própria. */
export function regraDoAtalho(atalho: Atalho, data: DataCivil, fim: FimDaSerie = nunca): RegraDeRecorrencia | null {
  switch (atalho) {
    case "diario":
      return { frequencia: "diaria", intervalo: 1, fim };
    case "diasUteis":
      return { frequencia: "semanal", intervalo: 1, diasDaSemana: [...DIAS_UTEIS], fim };
    case "semanal":
      return { frequencia: "semanal", intervalo: 1, diasDaSemana: [diaDaSemana(data)], fim };
    case "mensalDia":
      return { frequencia: "mensalDia", intervalo: 1, diaDoMes: diaDoMes(data), fim };
    case "mensalSemana":
      return {
        frequencia: "mensalSemana",
        intervalo: 1,
        semanaDoMes: semanaDoMesDe(data),
        diaDaSemana: diaDaSemana(data),
        fim,
      };
    default:
      return null;
  }
}

export function regraPersonalizada(p: Personalizado, data: DataCivil): RegraDeRecorrencia {
  const intervalo = Math.min(INTERVALO_MAXIMO, Math.max(1, Math.round(p.intervalo)));
  if (p.unidade === "dias") return { frequencia: "diaria", intervalo, fim: p.fim };
  if (p.unidade === "semanas") {
    const dias = [...new Set(p.diasDaSemana)].sort((a, b) => a - b);
    return {
      frequencia: "semanal",
      intervalo,
      diasDaSemana: dias.length > 0 ? dias : [diaDaSemana(data)],
      fim: p.fim,
    };
  }
  if (p.mensal === "dia") return { frequencia: "mensalDia", intervalo, diaDoMes: diaDoMes(data), fim: p.fim };
  return {
    frequencia: "mensalSemana",
    intervalo,
    semanaDoMes: semanaDoMesDe(data),
    diaDaSemana: diaDaSemana(data),
    fim: p.fim,
  };
}

/** O personalizado que reproduz uma regra (para abrir o personalizado já preenchido). */
export function personalizadoDaRegra(regra: RegraDeRecorrencia | null, data: DataCivil): Personalizado {
  const base: Personalizado = {
    intervalo: 1,
    unidade: "semanas",
    diasDaSemana: [diaDaSemana(data)],
    mensal: "dia",
    fim: nunca,
  };
  if (!regra) return base;
  const comum = { ...base, intervalo: regra.intervalo, fim: regra.fim };
  switch (regra.frequencia) {
    case "diaria":
      return { ...comum, unidade: "dias" };
    case "semanal":
      return { ...comum, unidade: "semanas", diasDaSemana: [...regra.diasDaSemana] };
    case "mensalDia":
      return { ...comum, unidade: "meses", mensal: "dia" };
    case "mensalSemana":
      return { ...comum, unidade: "meses", mensal: "semana" };
  }
}

const mesmosDias = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && [...a].sort().every((d, i) => d === [...b].sort()[i]);

/** Qual atalho a regra é (para marcar na folha); "personalizado" se nenhum casar. */
export function atalhoDaRegra(regra: RegraDeRecorrencia | null, data: DataCivil): Atalho {
  if (!regra) return "nao";
  if (regra.intervalo !== 1 || regra.fim.tipo !== "nunca") return "personalizado";
  for (const a of ["diario", "diasUteis", "semanal", "mensalDia", "mensalSemana"] as const) {
    const r = regraDoAtalho(a, data);
    if (!r || r.frequencia !== regra.frequencia) continue;
    if (r.frequencia === "semanal" && regra.frequencia === "semanal") {
      if (mesmosDias(r.diasDaSemana, regra.diasDaSemana)) return a;
      continue;
    }
    if (JSON.stringify(r) === JSON.stringify(regra)) return a;
  }
  return "personalizado";
}

const ordinal = (s: SemanaDoMes) => (s === -1 ? "última" : `${s}ª`);
/** Sábado e domingo são masculinos: "no 1º sábado", "todo domingo". */
const masculino = (d: number) => d === 0 || d === 6;

function naSemanaDoMes(semana: SemanaDoMes, dia: number): string {
  const nome = NOMES[dia] ?? "";
  if (semana === -1) return masculino(dia) ? `no último ${nome}` : `na última ${nome}`;
  return masculino(dia) ? `no ${semana}º ${nome}` : `na ${ordinal(semana)} ${nome}`;
}

/** Rótulos dos atalhos para a data do item: "Semanal na quarta", "Mensal na 1ª quarta". */
export function rotulosDosAtalhos(data: DataCivil): { id: Atalho; texto: string }[] {
  const d = diaDaSemana(data);
  const nome = NOMES[d] ?? "";
  return [
    { id: "nao", texto: "Não repete" },
    { id: "diario", texto: "Diário" },
    { id: "diasUteis", texto: "Dias úteis" },
    { id: "semanal", texto: `Semanal ${masculino(d) ? "no" : "na"} ${nome}` },
    { id: "mensalDia", texto: `Mensal no dia ${diaDoMes(data)}` },
    { id: "mensalSemana", texto: `Mensal ${naSemanaDoMes(semanaDoMesDe(data), d)}` },
    { id: "personalizado", texto: "Personalizado" },
  ];
}

function listar(partes: string[]): string {
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;
}

/** "31 de mar." */
function dataCurta(data: DataCivil): string {
  const [, m, d] = data.split("-").map(Number);
  return `${d} de ${MESES_CURTOS[(m ?? 1) - 1]}.`;
}

function textoDoFim(fim: FimDaSerie): string {
  if (fim.tipo === "ate") return `, até ${dataCurta(fim.data)}`;
  if (fim.tipo === "vezes") return `, ${fim.vezes} ${fim.vezes === 1 ? "vez" : "vezes"}`;
  return "";
}

/** Resumo legível: "Toda seg, qua e sex, até 31 de mar.". */
export function resumoDaRegra(regra: RegraDeRecorrencia | null): string {
  if (!regra) return "Não repete";
  const n = regra.intervalo;
  let texto: string;
  switch (regra.frequencia) {
    case "diaria":
      texto = n === 1 ? "Todo dia" : `A cada ${n} dias`;
      break;
    case "semanal": {
      const dias = ORDEM_DA_SEMANA.filter((d) => regra.diasDaSemana.includes(d));
      let quais: string;
      if (dias.length === 7) quais = "todos os dias";
      else if (mesmosDias(dias, DIAS_UTEIS)) quais = "dias úteis";
      else if (dias.length === 1) {
        const d = dias[0] ?? 0;
        quais = `${masculino(d) ? "todo" : "toda"} ${NOMES[d]}`;
      } else quais = `${masculino(dias[0] ?? 0) ? "todo" : "toda"} ${listar(dias.map((d) => CURTOS[d] ?? ""))}`;
      if (n === 1) {
        texto =
          quais === "todos os dias" ? "Todo dia" : quais === "dias úteis" ? "Dias úteis (seg a sex)" : capitalizar(quais);
      } else {
        texto = `A cada ${n} semanas: ${quais === "dias úteis" ? "seg a sex" : quais.replace(/^todo |^toda /, "")}`;
      }
      break;
    }
    case "mensalDia":
      texto = `${n === 1 ? "Todo mês" : `A cada ${n} meses`} no dia ${regra.diaDoMes}`;
      break;
    case "mensalSemana":
      texto = `${n === 1 ? "Todo mês" : `A cada ${n} meses`} ${naSemanaDoMes(regra.semanaDoMes, regra.diaDaSemana)}`;
      break;
  }
  return texto + textoDoFim(regra.fim);
}

function capitalizar(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Problema da regra que impede salvar, ou null. */
export function erroDaRegra(regra: RegraDeRecorrencia | null, data: DataCivil): string | null {
  if (!regra) return null;
  if (regra.intervalo < 1 || regra.intervalo > INTERVALO_MAXIMO) return `A cada 1 a ${INTERVALO_MAXIMO}`;
  if (regra.frequencia === "semanal" && regra.diasDaSemana.length === 0) return "Escolha pelo menos um dia";
  if (regra.fim.tipo === "ate" && regra.fim.data < data) return "O fim da repetição é antes do início";
  if (regra.fim.tipo === "vezes" && (regra.fim.vezes < 1 || regra.fim.vezes > VEZES_MAXIMO)) {
    return `Entre 1 e ${VEZES_MAXIMO} ocorrências`;
  }
  return null;
}
