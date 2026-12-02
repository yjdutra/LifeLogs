import { regraViolada } from "../../lib/erros.js";
import {
  type DataCivil,
  diaDaSemana,
  maiorData,
  menorData,
  segundaDaSemana,
  somarDias,
} from "../datas/index.js";

/**
 * Gamificação por hábito e geral (PROPOSTA §4.4). Dois níveis por dia:
 * - **manter a ofensiva**: ≥ 1 item concluído (ou registro avulso) no dia;
 * - **bater a meta**: pontos do dia ≥ meta diária.
 *
 * Ofensiva = dias seguidos mantidos. Dia fora dos dias ativos sem registro é neutro
 * (não quebra nem soma); com registro, soma. Hoje ainda sem registro não quebra: a
 * ofensiva fica "em risco" até o fim do dia. Semanas vão de segunda a domingo.
 *
 * Cada dia é avaliado com a configuração VIGENTE NAQUELE DIA (`VersaoDoHabito`, decisão
 * do tech lead na 2ª revisão do qa): mudar meta ou dias ativos, arquivar e desarquivar
 * valem a partir do dia da mudança e nunca reescrevem o passado.
 * Só entram aqui os pontos que contam para a ofensiva (`somarPontosPorDia(…, "ofensiva")`):
 * registro de antes de ontem fica no histórico de pontos, mas não muda ofensiva, meta
 * do dia nem recordes; e desfazer depois que o dia congelou também não
 * (`contaParaOfensiva` e `planejarDesfazerPontos`, em pontuacao.ts).
 * Período arquivado: no dia do arquivamento, o hábito só entra se teve registro;
 * depois, é neutro até o dia em que for desarquivado.
 */

export interface DiaAvaliado {
  ativo: boolean;
  manteve: boolean;
  bateuMeta: boolean;
}

/** O que a gamificação precisa saber de cada dia, por hábito ou somado. */
export interface Calendario {
  /** Primeiro dia que conta (criação do hábito ou primeiro registro, o que vier antes). */
  inicio: DataCivil;
  dia(data: DataCivil): DiaAvaliado;
}

/**
 * A configuração do hábito a partir de um dia local (`versoes_de_habito`). Vale até a
 * próxima versão. Antes da primeira, vale a primeira.
 */
export interface VersaoDoHabito {
  vigenteDesde: DataCivil;
  metaDiaria: number;
  diasAtivos: readonly number[];
  arquivado: boolean;
}

export interface HabitoParaOfensiva {
  /** Dia local da criação. */
  criadoEm: DataCivil;
  /** Todas as versões da configuração (ao menos uma), em qualquer ordem. */
  versoes: readonly VersaoDoHabito[];
  /** `somarPontosPorDia(linhas, "ofensiva")`. */
  pontosPorDia: ReadonlyMap<DataCivil, number>;
}

function inicioDoHabito(h: HabitoParaOfensiva): DataCivil {
  let inicio = h.criadoEm;
  for (const [data, pontos] of h.pontosPorDia) if (pontos > 0) inicio = menorData(inicio, data);
  return inicio;
}

const porVigencia = (a: VersaoDoHabito, b: VersaoDoHabito) => a.vigenteDesde.localeCompare(b.vigenteDesde);

/** O índice da versão vigente em `data` (lista ordenada; antes da primeira, a primeira). */
function indiceVigente(versoes: readonly VersaoDoHabito[], data: DataCivil): number {
  let i = 0;
  while (i + 1 < versoes.length && versoes[i + 1]!.vigenteDesde <= data) i++;
  return i;
}

/** A configuração vigente em `data`. */
export function versaoVigente(versoes: readonly VersaoDoHabito[], data: DataCivil): VersaoDoHabito {
  const ordenadas = [...versoes].sort(porVigencia);
  const v = ordenadas[indiceVigente(ordenadas, data)];
  if (!v) throw new Error("Hábito sem versão de configuração.");
  return v;
}

export function calendarioDoHabito(h: HabitoParaOfensiva): Calendario {
  const inicio = inicioDoHabito(h);
  const versoes = [...h.versoes].sort(porVigencia);
  if (versoes.length === 0) throw new Error("Hábito sem versão de configuração.");
  const ativos = versoes.map((v) => new Set(v.diasAtivos));
  return {
    inicio,
    dia(data) {
      const i = indiceVigente(versoes, data);
      const v = versoes[i]!;
      const pontos = h.pontosPorDia.get(data) ?? 0;
      const manteve = pontos > 0;
      let ativo = data >= inicio && ativos[i]!.has(diaDaSemana(data));
      if (v.arquivado) {
        // Arquivado: só o próprio dia do arquivamento conta, e só se teve registro.
        const diaDoArquivamento = data === v.vigenteDesde && !(versoes[i - 1]?.arquivado ?? false);
        if (!diaDoArquivamento) return { ativo: false, manteve: false, bateuMeta: false };
        ativo &&= manteve;
      }
      return { ativo, manteve, bateuMeta: pontos >= v.metaDiaria };
    },
  };
}

/* ------------------------------------------------- mudar a configuração */

export interface ConfiguracaoDoHabito {
  metaDiaria: number;
  diasAtivos: number[];
  arquivado: boolean;
}

/** A primeira versão, gravada junto com o hábito. `hoje` = dia local da criação. */
export function versaoInicial(
  config: Pick<ConfiguracaoDoHabito, "metaDiaria" | "diasAtivos">,
  hoje: DataCivil,
): VersaoDoHabito {
  const problemas = problemasDaConfiguracao(config);
  if (problemas.length > 0) throw regraViolada(problemas.join(" "));
  return { vigenteDesde: hoje, ...normalizar({ ...config, arquivado: false }) };
}

/**
 * O que gravar em `versoes_de_habito` (chave: hábito + `vigenteDesde`):
 * - `gravar`: insere, ou substitui a versão do mesmo dia (várias mudanças no mesmo
 *   dia viram uma só);
 * - `remover`: a mudança de hoje voltou ao que valia antes de hoje: apaga a de hoje;
 * - `nada`: não mudou.
 * A camada de banco atualiza `habitos.meta_diaria`, `dias_ativos` e `arquivado_em`
 * (a configuração atual) na mesma transação.
 */
export type PlanoDeVersao =
  | { acao: "nada" }
  | { acao: "gravar"; versao: VersaoDoHabito }
  | { acao: "remover"; vigenteDesde: DataCivil };

/**
 * Mudar meta, dias ativos ou arquivamento vale de hoje em diante (no fuso do usuário).
 * Se o fuso mudou e "hoje" ficou antes da última versão, vale a partir dela.
 */
export function planejarVersaoDoHabito(
  versoes: readonly VersaoDoHabito[],
  mudanca: Partial<ConfiguracaoDoHabito>,
  hoje: DataCivil,
): PlanoDeVersao {
  const ordenadas = [...versoes].sort(porVigencia);
  const ultima = ordenadas.at(-1);
  if (!ultima) throw new Error("Hábito sem versão de configuração.");
  const nova = normalizar({
    metaDiaria: mudanca.metaDiaria ?? ultima.metaDiaria,
    diasAtivos: mudanca.diasAtivos ?? [...ultima.diasAtivos],
    arquivado: mudanca.arquivado ?? ultima.arquivado,
  });
  const problemas = problemasDaConfiguracao(nova);
  if (problemas.length > 0) throw regraViolada(problemas.join(" "));
  if (configuracoesIguais(nova, ultima)) return { acao: "nada" };

  const dia = maiorData(hoje, ultima.vigenteDesde);
  if (ultima.vigenteDesde === dia) {
    const anterior = ordenadas.at(-2);
    if (anterior && configuracoesIguais(nova, anterior)) return { acao: "remover", vigenteDesde: dia };
  }
  return { acao: "gravar", versao: { vigenteDesde: dia, ...nova } };
}

function normalizar(c: ConfiguracaoDoHabito): ConfiguracaoDoHabito {
  return { ...c, diasAtivos: [...new Set(c.diasAtivos)].sort((a, b) => a - b) };
}

function configuracoesIguais(a: ConfiguracaoDoHabito | VersaoDoHabito, b: ConfiguracaoDoHabito | VersaoDoHabito) {
  const dias = (x: readonly number[]) => [...new Set(x)].sort((m, n) => m - n).join(",");
  return a.metaDiaria === b.metaDiaria && a.arquivado === b.arquivado && dias(a.diasAtivos) === dias(b.diasAtivos);
}

/** Problemas da configuração (meta e dias ativos); vazio = válida. */
export function problemasDaConfiguracao(c: { diasAtivos: readonly number[]; metaDiaria: number }): string[] {
  const problemas: string[] = [];
  if (c.diasAtivos.length === 0) problemas.push("Escolha ao menos um dia ativo.");
  if (!c.diasAtivos.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) {
    problemas.push("Dia ativo vai de 0 (domingo) a 6 (sábado).");
  }
  if (!Number.isInteger(c.metaDiaria) || c.metaDiaria < 1 || c.metaDiaria > 99) {
    problemas.push("A meta diária vai de 1 a 99 pontos.");
  }
  return problemas;
}

/**
 * O geral junta os hábitos (passe TODOS, inclusive os arquivados: cada dia usa a versão
 * vigente de cada um, ver `calendarioDoHabito`). Decisão do usuário (2026-12-02):
 * - o dia é ativo se algum hábito está ativo nele; sem nenhum, é neutro (não quebra);
 * - mantém a ofensiva com ≥ 1 registro em QUALQUER hábito ATIVO naquele dia (registro
 *   num hábito que não é ativo no dia conta para ele, mas não para o geral);
 * - bate a meta só se TODOS os hábitos ativos naquele dia bateram a própria meta.
 */
export function calendarioGeral(habitos: readonly HabitoParaOfensiva[]): Calendario {
  const cals = habitos.map(calendarioDoHabito);
  const inicio = cals.reduce<DataCivil | null>(
    (menor, c) => (menor === null ? c.inicio : menorData(menor, c.inicio)),
    null,
  );
  return {
    inicio: inicio ?? "9999-12-31",
    dia(data) {
      const dias = cals.map((c) => c.dia(data));
      const ativos = dias.filter((d) => d.ativo);
      return {
        ativo: ativos.length > 0,
        manteve: ativos.some((d) => d.manteve),
        bateuMeta: ativos.length > 0 && ativos.every((d) => d.bateuMeta),
      };
    },
  };
}

export type EstadoDoDia =
  | "metaBatida"
  | "ofensivaMantida"
  /** Hoje, ainda sem registro. */
  | "pendente"
  /** Dia ativo passado sem registro: quebrou a ofensiva. */
  | "nada"
  /** Fora dos dias ativos e sem registro: neutro. */
  | "inativo"
  | "antesDoInicio"
  | "futuro";

/** O estado do dia no calendário do histórico. */
export function estadoDoDia(cal: Calendario, data: DataCivil, hoje: DataCivil): EstadoDoDia {
  if (data > hoje) return "futuro";
  const d = cal.dia(data);
  if (d.bateuMeta && d.manteve) return "metaBatida";
  if (d.manteve) return "ofensivaMantida";
  if (data < cal.inicio) return "antesDoInicio";
  if (!d.ativo) return "inativo";
  return data === hoje ? "pendente" : "nada";
}

export interface OfensivaAtual {
  dias: number;
  hojeFeito: boolean;
  /** Tem ofensiva, hoje é dia ativo e ainda não houve registro. */
  emRisco: boolean;
}

export function ofensivaAtual(cal: Calendario, hoje: DataCivil): OfensivaAtual {
  const dHoje = cal.dia(hoje);
  let dias = dHoje.manteve ? 1 : 0;
  for (let data = somarDias(hoje, -1); data >= cal.inicio; data = somarDias(data, -1)) {
    const d = cal.dia(data);
    if (d.manteve) dias++;
    else if (d.ativo) break;
  }
  return { dias, hojeFeito: dHoje.manteve, emRisco: !dHoje.manteve && dHoje.ativo && dias > 0 };
}

export interface Sequencia {
  dias: number;
  inicio: DataCivil;
  fim: DataCivil;
}

/**
 * A ofensiva atual com o primeiro e o último dia mantido (a faixa do calendário).
 * Mesma contagem de `ofensivaAtual`; null quando ela é 0.
 */
export function sequenciaAtual(cal: Calendario, hoje: DataCivil): Sequencia | null {
  let dias = 0;
  let inicio: DataCivil | null = null;
  let fim: DataCivil | null = null;
  if (cal.dia(hoje).manteve) {
    dias = 1;
    inicio = fim = hoje;
  }
  for (let data = somarDias(hoje, -1); data >= cal.inicio; data = somarDias(data, -1)) {
    const d = cal.dia(data);
    if (d.manteve) {
      dias++;
      inicio = data;
      fim ??= data;
    } else if (d.ativo) break;
  }
  return dias > 0 ? { dias, inicio: inicio!, fim: fim! } : null;
}

/** A maior ofensiva já feita (empate: a mais recente). Null se nunca houve. */
export function maiorOfensiva(cal: Calendario, hoje: DataCivil): Sequencia | null {
  let melhor: Sequencia | null = null;
  let dias = 0;
  let inicio = cal.inicio;
  for (let data = cal.inicio; data <= hoje; data = somarDias(data, 1)) {
    const d = cal.dia(data);
    if (d.manteve) {
      if (dias === 0) inicio = data;
      dias++;
      if (!melhor || dias >= melhor.dias) melhor = { dias, inicio, fim: data };
    } else if (d.ativo && data !== hoje) {
      dias = 0;
    }
  }
  return melhor;
}

export interface Semana {
  segunda: DataCivil;
  /** Dias ativos da semana (o denominador do "3 de 5"). */
  diasAtivos: number;
  /** Dias ativos que bateram a meta. */
  diasComMeta: number;
}

export function semana(cal: Calendario, qualquerDia: DataCivil): Semana {
  const segunda = segundaDaSemana(qualquerDia);
  let diasAtivos = 0;
  let diasComMeta = 0;
  for (let i = 0; i < 7; i++) {
    const d = cal.dia(somarDias(segunda, i));
    if (!d.ativo) continue;
    diasAtivos++;
    if (d.bateuMeta) diasComMeta++;
  }
  return { segunda, diasAtivos, diasComMeta };
}

/** A semana com mais dias de meta batida (empate: a mais recente). Null se nenhuma bateu. */
export function melhorSemana(cal: Calendario, hoje: DataCivil): Semana | null {
  let melhor: Semana | null = null;
  const ultima = segundaDaSemana(hoje);
  for (let s = segundaDaSemana(cal.inicio); s <= ultima; s = somarDias(s, 7)) {
    const atual = semana(cal, s);
    if (atual.diasComMeta > 0 && (!melhor || atual.diasComMeta >= melhor.diasComMeta)) {
      melhor = atual;
    }
  }
  return melhor;
}

export interface ResumoDeOfensiva {
  atual: OfensivaAtual;
  recorde: Sequencia | null;
  semanaAtual: Semana;
  melhorSemana: Semana | null;
}

export function resumirOfensiva(cal: Calendario, hoje: DataCivil): ResumoDeOfensiva {
  return {
    atual: ofensivaAtual(cal, hoje),
    recorde: maiorOfensiva(cal, hoje),
    semanaAtual: semana(cal, hoje),
    melhorSemana: melhorSemana(cal, hoje),
  };
}
