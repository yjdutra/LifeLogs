/**
 * Quem pede e quando. Toda regra de produto recebe isto da fachada (REST ou MCP):
 * `agora` é lido UMA vez por pedido, e cada transação calcula `hoje` uma vez a partir
 * dele, no fuso da conta (`hojeDoUsuario`).
 */
export interface ContextoDoUsuario {
  usuarioId: string;
  /** Fuso IANA da conta. */
  fuso: string;
  agora: Date;
  /** Sessão do app que fez o pedido (null no MCP). */
  sessaoId: string | null;
  /** Pedido vindo de um agente (MCP): marca `criadoPorIa` / `registradoPorIa`. */
  porIa: boolean;
}
