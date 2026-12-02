import type { DataCivil } from "@/dados/tipos";

/**
 * Datas civis ("AAAA-MM-DD") só para exibir. Contas de agenda e ofensiva são do domínio.
 * Tudo em UTC para não depender do fuso do aparelho: a data já chega no fuso do usuário.
 */

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const DIAS_CURTOS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const DIAS_LONGOS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
/** Letras de segunda a domingo (a semana começa na segunda). */
export const LETRAS_SEMANA = ["S", "T", "Q", "Q", "S", "S", "D"] as const;

function partes(data: DataCivil): [number, number, number] {
  const [a, m, d] = data.split("-").map(Number);
  return [a ?? 1970, m ?? 1, d ?? 1];
}

function paraUtc(data: DataCivil): Date {
  const [a, m, d] = partes(data);
  return new Date(Date.UTC(a, m - 1, d));
}

function deUtc(dt: Date): DataCivil {
  return dt.toISOString().slice(0, 10);
}

export function somarDias(data: DataCivil, n: number): DataCivil {
  const dt = paraUtc(data);
  dt.setUTCDate(dt.getUTCDate() + n);
  return deUtc(dt);
}

/** 0 = domingo … 6 = sábado. */
export function diaDaSemana(data: DataCivil): number {
  return paraUtc(data).getUTCDay();
}

/** 0 = segunda … 6 = domingo. */
export function indiceNaSemana(data: DataCivil): number {
  return (diaDaSemana(data) + 6) % 7;
}

export function diaDoMes(data: DataCivil): number {
  return partes(data)[2];
}

/** "AAAA-MM" de uma data. */
export function mesDe(data: DataCivil): string {
  return data.slice(0, 7);
}

export function somarMeses(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const total = (a ?? 1970) * 12 + ((m ?? 1) - 1) + n;
  const ano = Math.floor(total / 12);
  const mm = (total % 12) + 1;
  return `${ano}-${String(mm).padStart(2, "0")}`;
}

/** Todas as datas de um mês "AAAA-MM". */
export function datasDoMes(mes: string): DataCivil[] {
  const [a, m] = mes.split("-").map(Number);
  const total = new Date(Date.UTC(a ?? 1970, m ?? 1, 0)).getUTCDate();
  return Array.from({ length: total }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`);
}

/**
 * Semanas (segunda a domingo) que cobrem o mês "AAAA-MM", com os dias dos meses vizinhos
 * que completam a primeira e a última semana. Dá 4, 5 ou 6 linhas.
 */
export function gradeDoMes(mes: string): DataCivil[][] {
  const datas = datasDoMes(mes);
  const primeira = datas[0];
  const ultima = datas[datas.length - 1];
  if (!primeira || !ultima) return [];
  const inicio = somarDias(primeira, -indiceNaSemana(primeira));
  const fim = somarDias(ultima, 6 - indiceNaSemana(ultima));
  const semanas: DataCivil[][] = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 7)) {
    semanas.push(Array.from({ length: 7 }, (_, i) => somarDias(d, i)));
  }
  return semanas;
}

/** "qua, 2 de dez." */
export function legendaCurta(data: DataCivil): string {
  const [, m, d] = partes(data);
  return `${DIAS_CURTOS[diaDaSemana(data)]}, ${d} de ${MESES[m - 1]?.slice(0, 3)}.`;
}

/** "Quarta, 2 de dezembro" */
export function legendaLonga(data: DataCivil): string {
  const [, m, d] = partes(data);
  return `${DIAS_LONGOS[diaDaSemana(data)]}, ${d} de ${MESES[m - 1]}`;
}

/** "Dezembro 2026" */
export function tituloDoMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  const nome = MESES[(m ?? 1) - 1] ?? "";
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} ${a}`;
}

/** 870 → "14:30" */
export function hora(minutos: number): string {
  const h = Math.floor(minutos / 60) % 24;
  const m = minutos % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Legenda de atraso dentro de hoje: "há 2 h" ou "há 20 min". */
export function haQuanto(minutosAtras: number): string {
  if (minutosAtras < 60) return `há ${minutosAtras} min`;
  return `há ${Math.floor(minutosAtras / 60)} h`;
}

/** "S T Q Q S" a partir dos dias ativos do domínio (0 = domingo). */
export function diasAtivosEmLetras(diasAtivos: readonly number[]): string {
  const ordem = [1, 2, 3, 4, 5, 6, 0];
  return ordem
    .map((d, i) => (diasAtivos.includes(d) ? LETRAS_SEMANA[i] : null))
    .filter(Boolean)
    .join(" ");
}
