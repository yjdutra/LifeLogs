import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env } from "../../lib/env.js";
import { naoAutorizado } from "../../lib/erros.js";

/**
 * Access token: JWT HS256 (HMAC-SHA256 com `AUTH_SECRET`), 15 minutos, sem estado no
 * cliente. `sid` aponta a sessão: o servidor confere a cada pedido que ela segue viva,
 * então sair (logout) ou um refresh reusado cortam o acesso na hora.
 * Refresh token: 32 bytes aleatórios (base64url), guardado só como SHA-256.
 */
export const DURACAO_DO_ACCESS_TOKEN_MS = 15 * 60_000;
export const DURACAO_DA_SESSAO_MS = 90 * 24 * 60 * 60_000;

/** Cabeçalho fixo: só HS256 é aceito (nada de `alg: none` nem troca de algoritmo). */
const CABECALHO = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");

const conteudoSchema = z.object({
  sub: z.string().uuid(),
  sid: z.string().uuid(),
  iat: z.number().int(),
  exp: z.number().int(),
});

export type ConteudoDoToken = z.infer<typeof conteudoSchema>;

const assinatura = (texto: string, segredo: string) =>
  createHmac("sha256", segredo).update(texto).digest();

export function assinarAccessToken(
  dados: { usuarioId: string; sessaoId: string; agora: Date },
  segredo: string = env.AUTH_SECRET,
): { token: string; expiraEm: Date } {
  const iat = Math.floor(dados.agora.getTime() / 1000);
  const expiraEm = new Date((iat * 1000) + DURACAO_DO_ACCESS_TOKEN_MS);
  const conteudo: ConteudoDoToken = {
    sub: dados.usuarioId,
    sid: dados.sessaoId,
    iat,
    exp: Math.floor(expiraEm.getTime() / 1000),
  };
  const corpo = `${CABECALHO}.${Buffer.from(JSON.stringify(conteudo)).toString("base64url")}`;
  return { token: `${corpo}.${assinatura(corpo, segredo).toString("base64url")}`, expiraEm };
}

/** Confere assinatura e validade. Qualquer defeito vira 401, sem dizer qual. */
export function verificarAccessToken(
  token: string,
  agora: Date,
  segredo: string = env.AUTH_SECRET,
): ConteudoDoToken {
  const invalido = () => naoAutorizado("Sessão inválida ou expirada. Entre de novo.");
  const partes = token.split(".");
  if (partes.length !== 3 || partes[0] !== CABECALHO) throw invalido();
  const recebida = Buffer.from(partes[2]!, "base64url");
  const esperada = assinatura(`${partes[0]}.${partes[1]}`, segredo);
  if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) throw invalido();

  let conteudo: ConteudoDoToken;
  try {
    conteudo = conteudoSchema.parse(JSON.parse(Buffer.from(partes[1]!, "base64url").toString("utf8")));
  } catch {
    throw invalido();
  }
  if (conteudo.exp * 1000 <= agora.getTime()) throw invalido();
  return conteudo;
}

export function novoRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

/** O que o banco guarda do refresh token. */
export function hashDoRefreshToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
