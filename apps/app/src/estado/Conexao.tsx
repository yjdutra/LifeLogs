import { createContext, useContext } from "react";

/**
 * Estado da conexão que as telas mostram (§3.0, Offline): vem da última busca do dia de
 * Hoje. Fora do app logado (Login), não há valor e nada aparece.
 */
export interface EstadoDaConexao {
  /** A última busca falhou por falta de conexão (ou tempo): a tela mostra o cache. */
  offline: boolean;
  /** `Date.now()` dos dados em cache, para "dados de 14:05". */
  atualizadoEm: number | null;
  tentarDeNovo: () => void;
}

export const ContextoConexao = createContext<EstadoDaConexao | null>(null);

export const useConexao = (): EstadoDaConexao | null => useContext(ContextoConexao);
