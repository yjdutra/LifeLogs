import { createSign } from "node:crypto";
import { PUSH_CHANNEL_REMINDERS } from "@lifelogs/shared";
import type { ContaDeServicoDoFcm } from "./env.js";

/**
 * Envio de push pelo FCM HTTP v1 (decisão 2026-12-04), sem dependência: o OAuth2 da
 * conta de serviço é um JWT RS256 assinado com `node:crypto`, trocado por um token de
 * acesso que fica em cache até perto de expirar. O domínio só conhece `RemetenteDePush`;
 * os testes injetam um falso (e este módulo recebe um `fetch` falso): nada de rede.
 *
 * Nenhuma linha daqui loga o token do aparelho, o token de acesso ou a chave.
 */

export interface MensagemDePush {
  titulo: string;
  corpo: string;
  /** O FCM só leva texto em `data`. */
  dados: Record<string, string>;
}

/**
 * - `tokenInvalido`: o FCM disse que o token não serve mais (UNREGISTERED /
 *   INVALID_ARGUMENT): quem chama desativa o aparelho;
 * - `falha`: passageira (rede, 5xx, cota, OAuth). `detalhe` nunca traz token.
 */
export type ResultadoDoEnvio =
  | { ok: true }
  | { ok: false; motivo: "tokenInvalido" | "falha"; detalhe: string };

export interface RemetenteDePush {
  enviar(tokenDoAparelho: string, mensagem: MensagemDePush): Promise<ResultadoDoEnvio>;
}

const ESCOPO = "https://www.googleapis.com/auth/firebase.messaging";
/** Vida pedida para o JWT de troca (o máximo que o Google aceita). */
const VIDA_DO_JWT_S = 3600;
/** Renova o token de acesso um pouco antes de ele vencer. */
const MARGEM_MS = 60_000;
const TEMPO_LIMITE_MS = 10_000;
/** Erros do FCM que significam "este token não vale mais" (desativar o aparelho). */
const ERROS_DE_TOKEN = new Set(["UNREGISTERED", "INVALID_ARGUMENT"]);

const base64url = (texto: string | Buffer) => Buffer.from(texto).toString("base64url");

/** JWT RS256 que a conta de serviço troca por um token de acesso (RFC 7523). */
export function assinarJwtDaConta(conta: ContaDeServicoDoFcm, agoraMs: number): string {
  const iat = Math.floor(agoraMs / 1000);
  const cabecalho = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const conteudo = base64url(
    JSON.stringify({ iss: conta.client_email, scope: ESCOPO, aud: conta.token_uri, iat, exp: iat + VIDA_DO_JWT_S }),
  );
  const assinatura = createSign("RSA-SHA256").update(`${cabecalho}.${conteudo}`).sign(conta.private_key);
  return `${cabecalho}.${conteudo}.${base64url(assinatura)}`;
}

/** A mensagem no formato do FCM v1: notificação + dados + canal Android de alta prioridade. */
export function corpoDaMensagem(tokenDoAparelho: string, m: MensagemDePush) {
  return {
    message: {
      token: tokenDoAparelho,
      notification: { title: m.titulo, body: m.corpo },
      data: m.dados,
      android: { priority: "high", notification: { channel_id: PUSH_CHANNEL_REMINDERS } },
    },
  };
}

class FalhaDeOAuth extends Error {}

/** `{ error: { status, details: [{ errorCode }] } }` → o código mais específico. */
async function codigoDoErro(resposta: Response): Promise<string | null> {
  try {
    const corpo = (await resposta.json()) as {
      error?: { status?: string; details?: { errorCode?: string }[] };
    };
    const detalhe = corpo.error?.details?.find((d) => typeof d.errorCode === "string")?.errorCode;
    return detalhe ?? corpo.error?.status ?? null;
  } catch {
    return null;
  }
}

export interface OpcoesDoFcm {
  conta: ContaDeServicoDoFcm;
  /** Testes trocam por um falso. */
  fetch?: typeof fetch;
  /** Relógio do cache do token (ms). */
  agora?: () => number;
}

export function criarRemetenteFcm(opcoes: OpcoesDoFcm): RemetenteDePush {
  const { conta } = opcoes;
  const buscar = opcoes.fetch ?? fetch;
  const agora = opcoes.agora ?? Date.now;
  const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(conta.project_id)}/messages:send`;

  let cache: { token: string; venceEm: number } | null = null;
  // Uma troca por vez: envios simultâneos esperam o mesmo token.
  let trocando: Promise<string> | null = null;

  async function trocarJwt(): Promise<string> {
    const resposta = await buscar(conta.token_uri, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: assinarJwtDaConta(conta, agora()),
      }).toString(),
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
    if (!resposta.ok) throw new FalhaDeOAuth(`OAuth HTTP ${resposta.status}`);
    const corpo = (await resposta.json()) as { access_token?: string; expires_in?: number };
    if (!corpo.access_token) throw new FalhaDeOAuth("OAuth sem access_token");
    cache = { token: corpo.access_token, venceEm: agora() + (corpo.expires_in ?? 3600) * 1000 };
    return corpo.access_token;
  }

  async function tokenDeAcesso(): Promise<string> {
    if (cache && agora() < cache.venceEm - MARGEM_MS) return cache.token;
    trocando ??= trocarJwt().finally(() => {
      trocando = null;
    });
    return trocando;
  }

  async function postar(tokenDoAparelho: string, m: MensagemDePush): Promise<Response> {
    return buscar(url, {
      method: "POST",
      headers: { authorization: `Bearer ${await tokenDeAcesso()}`, "content-type": "application/json" },
      body: JSON.stringify(corpoDaMensagem(tokenDoAparelho, m)),
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
  }

  return {
    async enviar(tokenDoAparelho, m) {
      try {
        let resposta = await postar(tokenDoAparelho, m);
        if (resposta.status === 401) {
          // Token de acesso revogado ou vencido antes da hora: troca e tenta uma vez.
          cache = null;
          resposta = await postar(tokenDoAparelho, m);
        }
        if (resposta.ok) return { ok: true };
        const codigo = await codigoDoErro(resposta);
        if (codigo !== null && ERROS_DE_TOKEN.has(codigo)) {
          return { ok: false, motivo: "tokenInvalido", detalhe: codigo };
        }
        return { ok: false, motivo: "falha", detalhe: `FCM HTTP ${resposta.status}${codigo ? ` ${codigo}` : ""}` };
      } catch (erro) {
        const detalhe =
          erro instanceof FalhaDeOAuth ? erro.message : `rede: ${erro instanceof Error ? erro.name : "erro"}`;
        return { ok: false, motivo: "falha", detalhe };
      }
    },
  };
}
