import {
  authStatusResponseSchema,
  loginRequestSchema,
  logoutRequestSchema,
  meResponseSchema,
  refreshRequestSchema,
  sessionResponseSchema,
  signupRequestSchema,
  updateMeRequestSchema,
} from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import {
  atualizarPerfil,
  cadastrar,
  entrar,
  perfil,
  renovar,
  sair,
  statusDaConta,
} from "../dominio/conta/index.js";
import { validarSaida } from "../lib/saida.js";
import { contexto, type OpcoesDeRotas } from "./autenticacao.js";

/**
 * Login (públicas). Rotas só validam, chamam o domínio e devolvem.
 * Entrada: `schema.parse` (422). Saída: `validarSaida` (500).
 */
export async function rotasPublicasDeConta(
  app: FastifyInstance,
  { relogio, emailDeCadastro }: OpcoesDeRotas & { emailDeCadastro: string | undefined },
): Promise<void> {
  app.get("/auth/status", async () => validarSaida(authStatusResponseSchema, await statusDaConta()));

  app.post("/auth/signup", async (request, reply) => {
    const entrada = signupRequestSchema.parse(request.body);
    const sessao = await cadastrar(entrada, { agora: relogio(), ip: request.ip, emailPermitido: emailDeCadastro });
    return reply.status(201).send(validarSaida(sessionResponseSchema, sessao));
  });

  app.post("/auth/login", async (request) => {
    const entrada = loginRequestSchema.parse(request.body);
    return validarSaida(sessionResponseSchema, await entrar(entrada, { agora: relogio(), ip: request.ip }));
  });

  app.post("/auth/refresh", async (request) => {
    const { refreshToken } = refreshRequestSchema.parse(request.body);
    return validarSaida(sessionResponseSchema, await renovar(refreshToken, { agora: relogio() }));
  });

  app.post("/auth/logout", async (request, reply) => {
    const { refreshToken } = logoutRequestSchema.parse(request.body);
    await sair(refreshToken, { agora: relogio() });
    return reply.status(204).send();
  });
}

/** Perfil (atrás do login). */
export async function rotasDeConta(app: FastifyInstance): Promise<void> {
  app.get("/me", async (request) => validarSaida(meResponseSchema, await perfil(contexto(request))));

  app.patch("/me", async (request) => {
    const entrada = updateMeRequestSchema.parse(request.body);
    return validarSaida(meResponseSchema, await atualizarPerfil(contexto(request), entrada));
  });
}
