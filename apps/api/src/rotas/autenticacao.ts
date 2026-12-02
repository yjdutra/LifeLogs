import type { FastifyReply, FastifyRequest } from "fastify";
import { autenticar, type ContextoDoUsuario } from "../dominio/conta/index.js";
import { naoAutorizado } from "../lib/erros.js";

declare module "fastify" {
  interface FastifyRequest {
    /** Quem pede, preenchido por `exigirLogin` nas rotas de produto. */
    contexto: ContextoDoUsuario | null;
  }
}

/** Relógio da API (testes trocam por um controlável). */
export type Relogio = () => Date;

export interface OpcoesDeRotas {
  relogio: Relogio;
}

/**
 * Hook das rotas de produto: `Authorization: Bearer <access token>` → contexto do
 * usuário (com o `agora` do pedido). Sem token, token inválido/expirado ou sessão
 * encerrada: 401 com `WWW-Authenticate: Bearer`.
 */
export function exigirLogin(relogio: Relogio) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const token = request.headers.authorization?.match(/^Bearer[ \t]+(.+)$/i)?.[1]?.trim();
    if (!token) throw naoAutorizado();
    request.contexto = await autenticar(token, relogio());
  };
}

/** O contexto do pedido (só existe atrás de `exigirLogin`). */
export function contexto(request: FastifyRequest): ContextoDoUsuario {
  if (!request.contexto) throw naoAutorizado();
  return request.contexto;
}
