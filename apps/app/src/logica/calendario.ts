import type { DataCivil, DiaDoHistorico, EstadoDoDia } from "@/dados/tipos";
import { diaDoMes, gradeDoMes, mesDe, somarDias } from "@/lib/datas";

/**
 * Montagem visual do CalendarioOfensiva. Os estados de cada dia vêm prontos do domínio;
 * aqui só se decide como desenhar: estado da célula e a faixa contínua (estilo Duolingo).
 */

export type EstadoCelula =
  | "meta"
  | "mantida"
  | "nada"
  | "folga"
  | "pendente"
  | "futuro"
  | "semDados";

export type TipoFaixa = "atual" | "anterior";

export interface Celula {
  data: DataCivil;
  numero: number;
  estado: EstadoCelula;
  ehHoje: boolean;
  /** A célula está dentro de uma faixa (sequência de 2 ou mais dias). */
  faixa: TipoFaixa | null;
}

/** Um pedaço de faixa numa linha da semana, de `inicio` a `fim` (colunas 0 a 6). */
export interface PedacoFaixa {
  inicio: number;
  fim: number;
  tipo: TipoFaixa;
  /** Dias de folga dentro da sequência: a faixa passa tracejada. */
  tracejada: boolean;
  arredondaInicio: boolean;
  arredondaFim: boolean;
}

export interface LinhaCalendario {
  celulas: (Celula | null)[];
  faixas: PedacoFaixa[];
}

export function estadoDaCelula(estado: EstadoDoDia | undefined): EstadoCelula {
  switch (estado) {
    case "metaBatida":
      return "meta";
    case "ofensivaMantida":
      return "mantida";
    case "nada":
      return "nada";
    case "inativo":
      return "folga";
    case "pendente":
      return "pendente";
    case "futuro":
      return "futuro";
    default:
      return "semDados";
  }
}

const mantido = (e: EstadoDoDia | undefined) => e === "metaBatida" || e === "ofensivaMantida";

interface Sequencia {
  inicio: DataCivil;
  fim: DataCivil;
  tamanho: number;
}

/**
 * Sequências de dias mantidos. Folga no meio não quebra (e entra na sequência);
 * folga nas pontas fica de fora.
 */
export function sequencias(estados: ReadonlyMap<DataCivil, EstadoDoDia>): Sequencia[] {
  const datas = [...estados.keys()].sort();
  const primeira = datas[0];
  const ultima = datas[datas.length - 1];
  if (!primeira || !ultima) return [];
  const resultado: Sequencia[] = [];
  let atual: Sequencia | null = null;
  for (let d = primeira; d <= ultima; d = somarDias(d, 1)) {
    const e = estados.get(d);
    if (mantido(e)) {
      if (atual) {
        atual.fim = d;
      } else {
        atual = { inicio: d, fim: d, tamanho: 0 };
        resultado.push(atual);
      }
    } else if (e !== "inativo") {
      atual = null;
    }
  }
  for (const s of resultado) {
    let n = 0;
    for (let d = s.inicio; d <= s.fim; d = somarDias(d, 1)) n++;
    s.tamanho = n;
  }
  return resultado;
}

/** A sequência atual: nada quebrou entre o fim dela e hoje (só folga ou hoje pendente). */
function ehAtual(s: Sequencia, estados: ReadonlyMap<DataCivil, EstadoDoDia>, hoje: DataCivil) {
  for (let d = somarDias(s.fim, 1); d <= hoje; d = somarDias(d, 1)) {
    const e = estados.get(d);
    if (e === "inativo") continue;
    if (d === hoje && e === "pendente") continue;
    return false;
  }
  return true;
}

export function montarCalendario(
  mes: string,
  historico: readonly DiaDoHistorico[],
  hoje: DataCivil,
): LinhaCalendario[] {
  const estados = new Map(historico.map((d) => [d.data, d.estado] as const));

  const faixaDoDia = new Map<DataCivil, TipoFaixa>();
  for (const s of sequencias(estados)) {
    if (s.tamanho < 2) continue;
    const tipo: TipoFaixa = ehAtual(s, estados, hoje) ? "atual" : "anterior";
    for (let d = s.inicio; d <= s.fim; d = somarDias(d, 1)) faixaDoDia.set(d, tipo);
  }

  // Mesma grade do CalendarioMes; aqui os dias dos meses vizinhos ficam vazios.
  return gradeDoMes(mes).map((semana): LinhaCalendario => {
    const linha = semana.map((data): Celula | null =>
      mesDe(data) !== mes
        ? null
        : {
            data,
            numero: diaDoMes(data),
            estado: estadoDaCelula(estados.get(data)),
            ehHoje: data === hoje,
            faixa: faixaDoDia.get(data) ?? null,
          },
    );
    return { celulas: linha, faixas: faixasDaLinha(linha) };
  });
}

/** Junta colunas vizinhas da mesma faixa e divide em pedaços cheios e tracejados. */
function faixasDaLinha(linha: (Celula | null)[]): PedacoFaixa[] {
  const pedacos: PedacoFaixa[] = [];
  let col = 0;
  while (col < 7) {
    const c = linha[col];
    if (!c?.faixa) {
      col++;
      continue;
    }
    const tipo = c.faixa;
    let fim = col;
    while (fim + 1 < 7 && linha[fim + 1]?.faixa === tipo) fim++;
    // divide o trecho [col, fim] em pedaços por folga
    let ini = col;
    while (ini <= fim) {
      const tracejada = linha[ini]?.estado === "folga";
      let f = ini;
      while (f + 1 <= fim && (linha[f + 1]?.estado === "folga") === tracejada) f++;
      pedacos.push({
        inicio: ini,
        fim: f,
        tipo,
        tracejada,
        arredondaInicio: ini === col,
        arredondaFim: f === fim,
      });
      ini = f + 1;
    }
    col = fim + 1;
  }
  return pedacos;
}
