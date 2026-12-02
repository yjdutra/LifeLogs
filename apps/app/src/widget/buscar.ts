import type { TodayResponse } from "@lifelogs/shared";

import { ehErroDaApi } from "@/api/erros";

import type { LeituraDaOfensiva, Situacao } from "./estado";

/**
 * A busca do widget: `GET /today` com a mesma sessão do app (o cliente da API renova o access
 * token com o refresh do secure-store, uma renovação por vez). O widget não derruba nada:
 * - sem refresh guardado, ou refresh recusado (401) → "Entre no LifeLogs";
 * - sem conexão, tempo esgotado ou erro da API → cache (ou "Não deu para carregar").
 * Refresh recusado encerra a sessão no cliente; se o app estiver aberto, ele vai ao Login,
 * como em qualquer 401 do próprio app.
 */

/** `GET /today` → leitura da ofensiva geral (§2.4: `dias`, `mantidaHoje`, folga e fuso). */
export function leituraDaApi(r: Pick<TodayResponse, "date" | "timezone" | "summary">, lidoEm: number): LeituraDaOfensiva {
  return {
    data: r.date,
    fuso: r.timezone,
    dias: r.summary.streak.days,
    mantidaHoje: r.summary.streak.keptToday,
    folgaHoje: r.summary.restDay,
    lidoEm,
  };
}

export interface DependenciasDaBusca {
  /** Há refresh token guardado (sessão aberta no aparelho). */
  temSessao: () => Promise<boolean>;
  buscarHoje: () => Promise<TodayResponse>;
  agora?: () => number;
}

export async function buscarSituacao(cache: LeituraDaOfensiva | null, d: DependenciasDaBusca): Promise<Situacao> {
  try {
    if (!(await d.temSessao())) return { tipo: "semSessao" };
    const r = await d.buscarHoje();
    return { tipo: "dados", leitura: leituraDaApi(r, (d.agora ?? Date.now)()) };
  } catch (e) {
    if (ehErroDaApi(e) && e.tipo === "sessao") return { tipo: "semSessao" };
    return { tipo: "erro", cache };
  }
}
