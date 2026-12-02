import { randomUUID } from "node:crypto";
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from "fastify";
import { buildApp } from "../../src/app.js";
import {
  assinarAccessToken,
  gerarHashDeSenha,
  limiteDeCadastro,
  limiteDeLogin,
} from "../../src/dominio/conta/index.js";
import { prisma } from "../../src/lib/prisma.js";

/**
 * Apoio dos testes de integração da API REST: relógio controlável (regras de "hoje",
 * congelamento e validade de token), usuários criados direto no banco e um cliente
 * que assina o access token no instante do relógio.
 */

/** 2026-12-02 (quarta), 12:00 em São Paulo. */
export const INICIO = "2026-12-02T15:00:00.000Z";
export const HOJE = "2026-12-02";
export const SENHA = "senha-de-teste-123";

export class Relogio {
  agora: Date;
  constructor(iso = INICIO) {
    this.agora = new Date(iso);
  }
  avancar(ms: number): void {
    this.agora = new Date(this.agora.getTime() + ms);
  }
  avancarDias(n: number): void {
    this.avancar(n * 86_400_000);
  }
}

export async function criarApp(relogio: Relogio): Promise<FastifyInstance> {
  const app = await buildApp({ relogio: () => relogio.agora });
  await app.ready();
  return app;
}

/**
 * Apaga TODOS os usuários do banco de teste (o cadastro só funciona sem nenhum). Os
 * pontos saem antes: `registros_de_pontos → habitos` é RESTRICT.
 */
export async function limparBanco(): Promise<void> {
  await prisma.registroDePontos.deleteMany({});
  await prisma.usuario.deleteMany({});
  limiteDeLogin.limparTudo();
  limiteDeCadastro.limparTudo();
}

export interface Cliente {
  id: string;
  email: string;
  sessaoId: string;
  /** Pedido autenticado (token assinado no `agora` do relógio). */
  pedir(opcoes: InjectOptions): Promise<LightMyRequestResponse>;
  get(url: string): Promise<LightMyRequestResponse>;
  post(url: string, payload?: unknown): Promise<LightMyRequestResponse>;
  patch(url: string, payload: unknown): Promise<LightMyRequestResponse>;
  put(url: string, payload: unknown): Promise<LightMyRequestResponse>;
  del(url: string): Promise<LightMyRequestResponse>;
}

/** Cria o usuário direto no banco e entra por `POST /auth/login`. */
export async function novoUsuario(
  app: FastifyInstance,
  relogio: Relogio,
  opcoes: { email?: string; fuso?: string } = {},
): Promise<Cliente> {
  const email = opcoes.email ?? `qa-${randomUUID()}@exemplo.com`;
  const u = await prisma.usuario.create({
    data: { email, senhaHash: await gerarHashDeSenha(SENHA), fuso: opcoes.fuso ?? "America/Sao_Paulo" },
  });
  const login = await app.inject({ method: "POST", url: "/auth/login", payload: { email, password: SENHA } });
  if (login.statusCode !== 200) throw new Error(`login falhou: ${login.body}`);
  const token = (login.json() as { accessToken: string }).accessToken;
  const conteudo = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString()) as { sid: string };

  const cabecalhos = () => ({
    authorization: `Bearer ${assinarAccessToken({ usuarioId: u.id, sessaoId: conteudo.sid, agora: relogio.agora }).token}`,
  });
  const pedir = (o: InjectOptions) =>
    app.inject({ ...o, headers: { ...cabecalhos(), ...(o.headers ?? {}) } });
  return {
    id: u.id,
    email,
    sessaoId: conteudo.sid,
    pedir,
    get: (url) => pedir({ method: "GET", url }),
    post: (url, payload) => pedir({ method: "POST", url, ...(payload !== undefined ? { payload: payload as object } : {}) }),
    patch: (url, payload) => pedir({ method: "PATCH", url, payload: payload as object }),
    put: (url, payload) => pedir({ method: "PUT", url, payload: payload as object }),
    del: (url) => pedir({ method: "DELETE", url }),
  };
}

/** Corpo JSON tipado de forma frouxa (os testes conferem o contrato com o schema). */
export const corpo = (res: LightMyRequestResponse): any => res.json();
