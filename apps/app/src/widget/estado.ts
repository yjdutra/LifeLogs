import type { DataCivil } from "@/dados/tipos";
import { hora, somarDias } from "@/lib/datas";
import { instanteNoFuso } from "@/lib/relogio";

import type { EstadoDaOfensiva, Periodo } from "./catalogo";
import { periodoDe } from "./periodo";

/**
 * Dos dados da API ao que o widget mostra (§2.4 e §2.11). O widget não calcula a ofensiva:
 * `dias`, `mantidaHoje` e `folgaHoje` vêm da API (`GET /today`: `summary.streak.days`,
 * `summary.streak.keptToday` e `summary.restDay`); daqui só sai estado, período e textos.
 */

/** A última leitura boa da ofensiva geral (o que fica em cache no aparelho). */
export interface LeituraDaOfensiva {
  /** Data de referência da leitura (o "hoje" da API, no fuso da conta). */
  data: DataCivil;
  /** Fuso da conta (`GET /today` → `timezone`). */
  fuso: string;
  dias: number;
  mantidaHoje: boolean;
  folgaHoje: boolean;
  /** `Date.now()` de quando a API devolveu estes dados. */
  lidoEm: number;
}

/** Em que pé o widget está antes de decidir a arte. */
export type Situacao =
  | { tipo: "carregando" }
  | { tipo: "semSessao" }
  /** A API (ou o app) acabou de entregar a leitura. */
  | { tipo: "dados"; leitura: LeituraDaOfensiva }
  /** Sem conexão ou erro: usa o cache, se houver. */
  | { tipo: "erro"; cache: LeituraDaOfensiva | null };

export type Exibicao =
  | { tipo: "neutra"; frase: string }
  | {
      tipo: "ofensiva";
      estado: EstadoDaOfensiva;
      periodo: Periodo;
      /** Hoje no fuso do usuário (a chave do sorteio). */
      hoje: DataCivil;
      dias: number;
      /** "14:05" quando a leitura tem mais de 30 min (selo de dados antigos); senão null. */
      dadosDe: string | null;
    };

export const FRASES_NEUTRAS = {
  carregando: "Carregando…",
  semSessao: "Entre no LifeLogs",
  erro: "Não deu para carregar",
  antigo: "Abra o LifeLogs para atualizar",
} as const;

/** Depois disso a leitura é "antiga" e ganha o selo `cloud-off` (§2.11). */
export const VALIDADE_MS = 30 * 60_000;

/**
 * Estado pelos valores da API (§2.4):
 * - mantida hoje → ativa;
 * - 0 dias → começar (não há ofensiva para proteger, nem em dia de folga);
 * - folga hoje → folga (sem isso, a folga mostraria "Última chance!");
 * - senão → em risco.
 */
export function estadoDe(l: Pick<LeituraDaOfensiva, "dias" | "mantidaHoje" | "folgaHoje">): EstadoDaOfensiva {
  if (l.mantidaHoje) return "ativa";
  if (l.dias <= 0) return "comecar";
  if (l.folgaHoje) return "folga";
  return "risco";
}

/**
 * O que mostrar agora. A leitura vale para o dia dela:
 * - do dia de hoje → estado pelos valores;
 * - de ontem (cache, ex.: sem conexão depois da meia-noite) → hoje ainda não foi mantido, então
 *   em risco com o número do cache (começar, se era 0). Suposição de §2.11: o número certo
 *   depois da virada só vem da API ("só ontem recupera");
 * - mais antiga → neutra pedindo para abrir o app.
 */
export function resolverExibicao(s: Situacao, agora: Date, fusoPadrao: string): Exibicao {
  if (s.tipo === "carregando") return { tipo: "neutra", frase: FRASES_NEUTRAS.carregando };
  if (s.tipo === "semSessao") return { tipo: "neutra", frase: FRASES_NEUTRAS.semSessao };
  const leitura = s.tipo === "dados" ? s.leitura : s.cache;
  if (!leitura) return { tipo: "neutra", frase: FRASES_NEUTRAS.erro };

  const fuso = leitura.fuso || fusoPadrao;
  const agoraNoFuso = instanteNoFuso(agora, fuso);
  const periodo = periodoDe(agoraNoFuso.minutos);
  let estado: EstadoDaOfensiva;
  if (leitura.data === agoraNoFuso.data) estado = estadoDe(leitura);
  else if (leitura.data === somarDias(agoraNoFuso.data, -1)) estado = leitura.dias > 0 ? "risco" : "comecar";
  else return { tipo: "neutra", frase: FRASES_NEUTRAS.antigo };

  const antiga = agora.getTime() - leitura.lidoEm > VALIDADE_MS;
  const dadosDe = antiga ? hora(instanteNoFuso(new Date(leitura.lidoEm), fuso).minutos) : null;
  return { tipo: "ofensiva", estado, periodo, hoje: agoraNoFuso.data, dias: leitura.dias, dadosDe };
}

const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

/** `contentDescription` do widget inteiro (§2.1). */
export function descricaoParaLeitor(e: Exibicao, frase: string): string {
  const fim = "Toque para abrir o LifeLogs.";
  if (e.tipo === "neutra") return `${/[.!?…]$/.test(frase) ? frase : `${frase}.`} ${fim}`;
  const inicio =
    e.estado === "ativa"
      ? `Ofensiva de ${dias(e.dias)}, mantida hoje.`
      : e.estado === "risco"
        ? `Ofensiva de ${dias(e.dias)}, ainda não mantida hoje.`
        : e.estado === "folga"
          ? `Ofensiva de ${dias(e.dias)}, hoje é folga.`
          : "Ofensiva de 0 dias.";
  const corpo = e.estado === "folga" ? "" : ` ${frase}`;
  const antigos = e.dadosDe ? ` Dados de ${e.dadosDe}.` : "";
  return `${inicio}${corpo}${antigos} ${fim}`;
}
