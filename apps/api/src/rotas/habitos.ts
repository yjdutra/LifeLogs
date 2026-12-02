import {
  calendarQuerySchema,
  createEntryRequestSchema,
  createHabitRequestSchema,
  deleteEntryResponseSchema,
  entryParamsSchema,
  entryResponseSchema,
  habitDetailResponseSchema,
  habitListQuerySchema,
  habitListResponseSchema,
  habitResponseSchema,
  idParamsSchema,
  streakCalendarResponseSchema,
  updateEntryRequestSchema,
  updateHabitRequestSchema,
} from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import {
  arquivarHabito,
  calendarioDoHabitoNoMes,
  criarHabito,
  desfazerAvulso,
  detalharHabito,
  editarAvulso,
  editarHabito,
  listarHabitos,
  ofensivaGeralNoMes,
  registrarAvulso,
} from "../dominio/habitos/index.js";
import { validarSaida } from "../lib/saida.js";
import { contexto } from "./autenticacao.js";

/** Hábitos, registro avulso e ofensiva (atrás do login). Só validam, chamam o domínio e devolvem. */
export async function rotasDeHabitos(app: FastifyInstance): Promise<void> {
  app.get("/habits", async (request) => {
    const { status } = habitListQuerySchema.parse(request.query);
    return validarSaida(habitListResponseSchema, await listarHabitos(contexto(request), status));
  });

  app.post("/habits", async (request, reply) => {
    const entrada = createHabitRequestSchema.parse(request.body);
    const habit = await criarHabito(contexto(request), entrada);
    return reply.status(201).send(validarSaida(habitResponseSchema, { habit }));
  });

  app.get("/habits/:id", async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    return validarSaida(habitDetailResponseSchema, await detalharHabito(contexto(request), id));
  });

  app.patch("/habits/:id", async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    const entrada = updateHabitRequestSchema.parse(request.body);
    return validarSaida(habitResponseSchema, { habit: await editarHabito(contexto(request), id, entrada) });
  });

  app.post("/habits/:id/archive", async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    return validarSaida(habitResponseSchema, { habit: await arquivarHabito(contexto(request), id, true) });
  });

  app.post("/habits/:id/unarchive", async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    return validarSaida(habitResponseSchema, { habit: await arquivarHabito(contexto(request), id, false) });
  });

  app.get("/habits/:id/calendar", async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    const { month } = calendarQuerySchema.parse(request.query);
    return validarSaida(streakCalendarResponseSchema, await calendarioDoHabitoNoMes(contexto(request), id, month));
  });

  app.post("/habits/:id/entries", async (request, reply) => {
    const { id } = idParamsSchema.parse(request.params);
    const entrada = createEntryRequestSchema.parse(request.body);
    const resposta = await registrarAvulso(contexto(request), id, entrada);
    return reply.status(201).send(validarSaida(entryResponseSchema, resposta));
  });

  app.patch("/habits/:id/entries/:entryId", async (request) => {
    const { id, entryId } = entryParamsSchema.parse(request.params);
    const entrada = updateEntryRequestSchema.parse(request.body);
    return validarSaida(entryResponseSchema, await editarAvulso(contexto(request), id, entryId, entrada));
  });

  app.delete("/habits/:id/entries/:entryId", async (request) => {
    const { id, entryId } = entryParamsSchema.parse(request.params);
    return validarSaida(deleteEntryResponseSchema, await desfazerAvulso(contexto(request), id, entryId));
  });

  app.get("/streak", async (request) => {
    const { month } = calendarQuerySchema.parse(request.query);
    return validarSaida(streakCalendarResponseSchema, await ofensivaGeralNoMes(contexto(request), month));
  });
}
