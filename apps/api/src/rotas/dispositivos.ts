import {
  deviceResponseSchema,
  deviceTestResponseSchema,
  deviceTokenParamsSchema,
  registerDeviceRequestSchema,
} from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import { enviarPushDeTeste, registrarDispositivo, removerDispositivo } from "../dominio/notificacoes/index.js";
import type { RemetenteDePush } from "../lib/fcm.js";
import { validarSaida } from "../lib/saida.js";
import { contexto } from "./autenticacao.js";

export interface OpcoesDosDispositivos {
  /** Nulo: FCM não configurado (`POST /devices/test` responde 422). */
  remetente: RemetenteDePush | null;
}

/** Aparelhos de push (atrás do login). Só validam, chamam o domínio e devolvem. */
export async function rotasDeDispositivos(
  app: FastifyInstance,
  { remetente }: OpcoesDosDispositivos,
): Promise<void> {
  app.post("/devices", async (request) => {
    const entrada = registerDeviceRequestSchema.parse(request.body);
    return validarSaida(deviceResponseSchema, { device: await registrarDispositivo(contexto(request), entrada) });
  });

  // Antes de `/devices/:token`, para "test" não virar token.
  app.post("/devices/test", async (request) =>
    validarSaida(deviceTestResponseSchema, await enviarPushDeTeste(contexto(request), remetente, request.log)),
  );

  app.delete("/devices/:token", async (request, reply) => {
    const { token } = deviceTokenParamsSchema.parse(request.params);
    await removerDispositivo(contexto(request), token);
    return reply.status(204).send();
  });
}
