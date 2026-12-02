import { regraViolada } from "../../lib/erros.js";
import {
  anoMes,
  type DataCivil,
  type DiaDaSemana,
  diaDaSemana,
  diasEntre,
  diasNoMes,
  ehDataCivil,
  menorData,
  montarData,
  segundaDaSemana,
  somarDias,
} from "../datas/index.js";
import { colunasDaRegra } from "./colunas.js";
import type { FimDaSerie, RegraDeRecorrencia, SemanaDoMes } from "./tipos.js";

/**
 * As datas que uma regra gera, a partir do primeiro dia da série. Regras:
 * - a série começa no primeiro dia ≥ `inicio` que a regra dá;
 * - semanal conta semanas de segunda a domingo a partir da semana de `inicio`;
 * - mensal conta meses a partir do mês de `inicio`; mês sem o dia pedido (dia 31,
 *   "5ª terça") é **pulado**, como no Google Agenda e na RFC 5545, e não conta em "vezes";
 * - "vezes" conta as datas da regra, inclusive as que depois forem canceladas.
 */

/** Horizonte para séries sem fim quando se precisa de "todas as datas". */
const HORIZONTE_EM_ANOS = 100;
/** Trava de segurança contra regra que nunca casa (ex.: dia 30 de fevereiro a cada 12 meses). */
const MAX_PERIODOS = 200_000;

function limiteDoFim(fim: FimDaSerie, ate: DataCivil): DataCivil {
  return fim.tipo === "ate" ? menorData(fim.data, ate) : ate;
}

/** O dia do mês da `semana`-ésima `dia` da semana, ou null se o mês não tem. */
export function diaDaSemanaDoMes(
  ano: number,
  mes: number,
  semana: SemanaDoMes,
  dia: DiaDaSemana,
): number | null {
  const total = diasNoMes(ano, mes);
  if (semana === -1) {
    const ultimo = diaDaSemana(montarData(ano, mes, total));
    return total - ((ultimo - dia + 7) % 7);
  }
  const primeiro = diaDaSemana(montarData(ano, mes, 1));
  const d = 1 + ((dia - primeiro + 7) % 7) + 7 * (semana - 1);
  return d <= total ? d : null;
}

/** O dia que uma regra mensal dá no mês `mes` de `ano`, ou null se o mês não tem. */
function dataMensalNoMes(
  regra: Extract<RegraDeRecorrencia, { frequencia: "mensalDia" | "mensalSemana" }>,
  ano: number,
  mes: number,
): DataCivil | null {
  const dia =
    regra.frequencia === "mensalDia"
      ? regra.diaDoMes <= diasNoMes(ano, mes)
        ? regra.diaDoMes
        : null
      : diaDaSemanaDoMes(ano, mes, regra.semanaDoMes, regra.diaDaSemana);
  return dia === null ? null : montarData(ano, mes, dia);
}

/** O mês `meses` depois do mês de `data` (negativo: antes). */
function mesSomado(data: DataCivil, meses: number): { ano: number; mes: number } {
  const { ano, mes } = anoMes(data);
  const indice = ano * 12 + (mes - 1) + meses;
  return { ano: Math.floor(indice / 12), mes: (indice % 12) + 1 };
}

/** Quantos meses do mês de `de` ao mês de `ate` (negativo se `ate` vem antes). */
function mesesEntre(de: DataCivil, ate: DataCivil): number {
  const a = anoMes(de);
  const b = anoMes(ate);
  return (b.ano - a.ano) * 12 + (b.mes - a.mes);
}

/** As datas de um período (dia, semana ou mês de índice `p`), em ordem. */
function datasDoPeriodo(inicio: DataCivil, regra: RegraDeRecorrencia, p: number): DataCivil[] {
  switch (regra.frequencia) {
    case "diaria":
      return [somarDias(inicio, p * regra.intervalo)];
    case "semanal": {
      const semana = somarDias(segundaDaSemana(inicio), 7 * regra.intervalo * p);
      return [...new Set(regra.diasDaSemana.map((d) => (d + 6) % 7))]
        .sort((a, b) => a - b)
        .map((deslocamento) => somarDias(semana, deslocamento));
    }
    case "mensalDia":
    case "mensalSemana": {
      const { ano, mes } = mesSomado(inicio, regra.intervalo * p);
      const data = dataMensalNoMes(regra, ano, mes);
      return data === null ? [] : [data];
    }
  }
}

/** O primeiro dia do período `p` (para saber quando parar e onde começar). */
function inicioDoPeriodo(inicio: DataCivil, regra: RegraDeRecorrencia, p: number): DataCivil {
  switch (regra.frequencia) {
    case "diaria":
      return somarDias(inicio, p * regra.intervalo);
    case "semanal":
      return somarDias(segundaDaSemana(inicio), 7 * regra.intervalo * p);
    default: {
      const { ano, mes } = anoMes(inicio);
      const indice = ano * 12 + (mes - 1) + regra.intervalo * p;
      return montarData(Math.floor(indice / 12), (indice % 12) + 1, 1);
    }
  }
}

/** O último período que começa antes de `desde` (pular sem gerar, quando não há "vezes"). */
function periodoInicial(inicio: DataCivil, regra: RegraDeRecorrencia, desde: DataCivil): number {
  if (desde <= inicio) return 0;
  switch (regra.frequencia) {
    case "diaria":
      return Math.floor(diasEntre(inicio, desde) / regra.intervalo);
    case "semanal":
      return Math.floor(diasEntre(segundaDaSemana(inicio), desde) / (7 * regra.intervalo));
    default: {
      const a = anoMes(inicio);
      const b = anoMes(desde);
      const meses = (b.ano - a.ano) * 12 + (b.mes - a.mes);
      return Math.max(0, Math.floor(meses / regra.intervalo));
    }
  }
}

export interface OpcoesDeDatas {
  /** Última data a devolver, inclusive. Obrigatória: série sem fim não tem última. */
  ate: DataCivil;
  /** Primeira data a devolver, inclusive. A contagem de "vezes" sempre parte do início. */
  desde?: DataCivil;
}

/** As datas da série em `[desde, ate]`, em ordem. */
export function datasDaSerie(
  inicio: DataCivil,
  regra: RegraDeRecorrencia,
  opcoes: OpcoesDeDatas,
): DataCivil[] {
  const limite = limiteDoFim(regra.fim, opcoes.ate);
  const desde = opcoes.desde ?? inicio;
  const vezes = regra.fim.tipo === "vezes" ? regra.fim.vezes : Number.POSITIVE_INFINITY;
  const datas: DataCivil[] = [];
  let contadas = 0;

  // Com "vezes" é preciso contar desde o início; sem, dá para pular direto para `desde`.
  let p = regra.fim.tipo === "vezes" ? 0 : periodoInicial(inicio, regra, desde);
  for (let n = 0; n < MAX_PERIODOS; n++, p++) {
    if (inicioDoPeriodo(inicio, regra, p) > limite) break;
    for (const data of datasDoPeriodo(inicio, regra, p)) {
      if (data < inicio) continue;
      if (data > limite || contadas >= vezes) return datas;
      contadas++;
      if (data >= desde) datas.push(data);
    }
    if (contadas >= vezes) break;
  }
  return datas;
}

function horizonte(inicio: DataCivil): DataCivil {
  const { ano, mes, dia } = anoMes(inicio);
  return montarData(ano + HORIZONTE_EM_ANOS, mes, Math.min(dia, 28));
}

/** A primeira data da série (≥ `inicio`), ou null se a regra não gera nenhuma. */
export function primeiraDataDaSerie(inicio: DataCivil, regra: RegraDeRecorrencia): DataCivil | null {
  const semFim = { ...regra, fim: { tipo: "vezes", vezes: 1 } } as RegraDeRecorrencia;
  const [primeira] = datasDaSerie(inicio, semFim, { ate: horizonte(inicio) });
  if (primeira === undefined) return null;
  return regra.fim.tipo === "ate" && primeira > regra.fim.data ? null : primeira;
}

/** A última data da série, ou null se ela não tem fim (ou não gera nada). */
export function ultimaDataDaSerie(inicio: DataCivil, regra: RegraDeRecorrencia): DataCivil | null {
  if (regra.fim.tipo === "nunca") return null;
  const datas = datasDaSerie(inicio, regra, { ate: horizonte(inicio) });
  return datas.at(-1) ?? null;
}

/** A primeira data da série em `desde` ou depois, ou null se ela acaba antes. */
export function proximaDataDaSerie(
  inicio: DataCivil,
  regra: RegraDeRecorrencia,
  desde: DataCivil,
): DataCivil | null {
  // Janelas crescentes: quase sempre a próxima data está a menos de dois meses.
  for (const ate of [somarDias(desde, 62), somarDias(desde, 800), horizonte(desde)]) {
    const [data] = datasDaSerie(inicio, regra, { desde, ate });
    if (data !== undefined) return data;
    if (regra.fim.tipo === "ate" && regra.fim.data <= ate) return null;
  }
  return null;
}

/** As `n` primeiras datas da série (menos, se ela acabar antes). */
export function primeirasDatasDaSerie(
  inicio: DataCivil,
  regra: RegraDeRecorrencia,
  n: number,
): DataCivil[] {
  if (n <= 0) return [];
  const vezes = regra.fim.tipo === "vezes" ? Math.min(n, regra.fim.vezes) : n;
  const limitada = { ...regra, fim: { tipo: "vezes", vezes } } as RegraDeRecorrencia;
  const ate = regra.fim.tipo === "ate" ? regra.fim.data : horizonte(inicio);
  return datasDaSerie(inicio, limitada, { ate });
}

/**
 * A regra deslocada em `delta` dias, como no Google Agenda ao arrastar uma ocorrência
 * com "esta e as seguintes" ou "todas". `ancora` é a nova data DA OCORRÊNCIA
 * arrastada (decisão do tech lead, 2026-12-02): é dela que a regra mensal sai.
 * - diária: igual (quem anda é o início);
 * - semanal: cada dia da semana anda `delta` (quarta + 1 = quinta). A cada N semanas,
 *   só dá quando todos os dias caem na mesma semana (segunda a domingo): senão a regra
 *   não tem como dizer "domingo desta semana e segunda da próxima";
 * - mensal por dia: o dia do mês passa a ser o de `ancora`;
 * - mensal por semana: a Nª (ou última) do dia da semana de `ancora`;
 * - fim "até" anda `delta` dias (na mensal, ver `deslocarSerie`); "vezes" e "nunca" ficam.
 */
export function deslocarRegra(
  regra: RegraDeRecorrencia,
  ancora: DataCivil,
  delta: number,
): RegraDeRecorrencia {
  if (delta === 0) return regra;
  const fim: FimDaSerie =
    regra.fim.tipo === "ate" ? { tipo: "ate", data: somarDias(regra.fim.data, delta) } : regra.fim;
  switch (regra.frequencia) {
    case "diaria":
      return { ...regra, fim };
    case "semanal": {
      const semanas = new Set(
        regra.diasDaSemana.map((d) => Math.floor((((d + 6) % 7) + delta) / 7)),
      );
      if (regra.intervalo > 1 && semanas.size > 1) {
        throw regraViolada(
          "Nesta série a cada N semanas, a mudança de data espalharia os dias por duas " +
            "semanas. Escolha os dias da semana de novo.",
        );
      }
      const dias = regra.diasDaSemana.map((d) => ((((d + delta) % 7) + 7) % 7) as DiaDaSemana);
      return { ...regra, diasDaSemana: [...new Set(dias)].sort((a, b) => a - b), fim };
    }
    case "mensalDia":
      return { ...regra, diaDoMes: anoMes(ancora).dia, fim };
    case "mensalSemana": {
      const { ano, mes, dia } = anoMes(ancora);
      const ultima = dia + 7 > diasNoMes(ano, mes);
      const semana = (regra.semanaDoMes === -1 && ultima ? -1 : Math.ceil(dia / 7)) as SemanaDoMes;
      return { ...regra, semanaDoMes: semana, diaDaSemana: diaDaSemana(ancora), fim };
    }
  }
}

/** Uma série deslocada: a regra nova e para onde vai cada data da antiga. */
export interface SerieDeslocada {
  /** A regra nova, com o fim "até" já no lugar; "vezes" fica para quem corta a série. */
  regra: RegraDeRecorrencia;
  /**
   * A data nova da data antiga `k` (da regra antiga), ou null se ela some.
   * - diária e semanal: `k + delta`;
   * - mensal: a data da regra nova no mesmo mês relativo (o mês de `k` contado a partir
   *   do mês de `de`, aplicado ao mês de `para`). Mês sem o dia ("dia 31" em abril,
   *   "5ª terça") não tem data: a ocorrência some, como em "pula o mês".
   */
  imagem(k: DataCivil): DataCivil | null;
  /** Último dia que a série nova pode ter (a imagem da última data antiga), ou null sem fim. */
  ultimoDia: DataCivil | null;
}

/**
 * Desloca a série que começa em `inicio` arrastando a ocorrência `de` para `para`.
 * A âncora é a ocorrência arrastada: ela cai exatamente em `para`.
 */
export function deslocarSerie(
  inicio: DataCivil,
  regra: RegraDeRecorrencia,
  de: DataCivil,
  para: DataCivil,
): SerieDeslocada {
  const delta = diasEntre(de, para);
  const ultimaAntiga = regra.fim.tipo === "nunca" ? null : ultimaDataDaSerie(inicio, regra);
  if (delta === 0) return { regra, imagem: (k) => k, ultimoDia: ultimaAntiga };
  const nova = deslocarRegra(regra, para, delta);

  if (nova.frequencia !== "mensalDia" && nova.frequencia !== "mensalSemana") {
    const imagem = (k: DataCivil) => somarDias(k, delta);
    return { regra: nova, imagem, ultimoDia: ultimaAntiga === null ? null : imagem(ultimaAntiga) };
  }
  const deMeses = mesesEntre(de, para);
  const imagem = (k: DataCivil) => {
    const { ano, mes } = mesSomado(k, deMeses);
    return dataMensalNoMes(nova, ano, mes);
  };
  // A regra nova dá no máximo uma data por mês: o fim é o último dia do mês da imagem
  // da última data antiga (não ganha nem perde a última).
  let ultimoDia: DataCivil | null = null;
  if (ultimaAntiga !== null) {
    const { ano, mes } = mesSomado(ultimaAntiga, deMeses);
    ultimoDia = montarData(ano, mes, diasNoMes(ano, mes));
  }
  const fim: FimDaSerie =
    regra.fim.tipo === "ate"
      ? { tipo: "ate", data: ultimoDia ?? somarDias(regra.fim.data, delta) }
      : regra.fim;
  return { regra: { ...nova, fim }, imagem, ultimoDia };
}

/** A data é uma das que a regra gera (sem olhar exceções)? */
export function ehDataDaSerie(inicio: DataCivil, regra: RegraDeRecorrencia, data: DataCivil): boolean {
  if (data < inicio) return false;
  return datasDaSerie(inicio, regra, { desde: data, ate: data }).length === 1;
}

/** Quantas datas da regra caem antes de `corte` (para dividir uma série com "vezes"). */
export function contarDatasAntes(
  inicio: DataCivil,
  regra: RegraDeRecorrencia,
  corte: DataCivil,
): number {
  if (corte <= inicio) return 0;
  return datasDaSerie(inicio, regra, { ate: somarDias(corte, -1) }).length;
}

/**
 * Compara pela forma canônica das colunas (chaves em ordem fixa, dias sem repetição e
 * ordenados): `JSON.stringify` do objeto cru dependia da ordem das chaves.
 */
export function regrasIguais(a: RegraDeRecorrencia | null, b: RegraDeRecorrencia | null): boolean {
  return JSON.stringify(colunasDaRegra(a)) === JSON.stringify(colunasDaRegra(b));
}

const SEMANAS_DO_MES: readonly number[] = [1, 2, 3, 4, 5, -1];

const ehDiaDaSemana = (d: number) => Number.isInteger(d) && d >= 0 && d <= 6;

/** Problemas de forma da regra (sem olhar o item). Vazio = válida. */
export function problemasDaRegra(regra: RegraDeRecorrencia): string[] {
  const problemas: string[] = [];
  if (!Number.isInteger(regra.intervalo) || regra.intervalo < 1 || regra.intervalo > 999) {
    problemas.push("O intervalo da repetição vai de 1 a 999.");
  }
  if (regra.frequencia === "semanal") {
    if (regra.diasDaSemana.length === 0) problemas.push("Escolha ao menos um dia da semana.");
    if (!regra.diasDaSemana.every(ehDiaDaSemana)) {
      problemas.push("Dia da semana vai de 0 (domingo) a 6 (sábado).");
    }
  }
  if (regra.frequencia === "mensalDia") {
    if (!Number.isInteger(regra.diaDoMes) || regra.diaDoMes < 1 || regra.diaDoMes > 31) {
      problemas.push("O dia do mês vai de 1 a 31.");
    }
  }
  if (regra.frequencia === "mensalSemana") {
    if (!SEMANAS_DO_MES.includes(regra.semanaDoMes)) {
      problemas.push("A semana do mês vai de 1 a 5, ou -1 para a última.");
    }
    if (!ehDiaDaSemana(regra.diaDaSemana)) {
      problemas.push("Dia da semana vai de 0 (domingo) a 6 (sábado).");
    }
  }
  if (regra.fim.tipo === "ate" && !ehDataCivil(regra.fim.data)) {
    problemas.push("A data de fim da repetição é inválida.");
  }
  if (
    regra.fim.tipo === "vezes" &&
    (!Number.isInteger(regra.fim.vezes) || regra.fim.vezes < 1 || regra.fim.vezes > 9999)
  ) {
    problemas.push("O número de repetições vai de 1 a 9999.");
  }
  return problemas;
}
