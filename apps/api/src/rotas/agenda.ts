import {
  agendaMonthQuerySchema,
  agendaMonthResponseSchema,
  convertItemRequestSchema,
  createItemRequestSchema,
  dayQuerySchema,
  dayResponseSchema,
  deleteItemQuerySchema,
  deleteItemResponseSchema,
  idParamsSchema,
  itemResponseSchema,
  linkParamsSchema,
  linkUpsertRequestSchema,
  occurrenceParamsSchema,
  recordRequestSchema,
  recordResponseSchema,
  todayResponseSchema,
  updateItemRequestSchema,
  updateItemResponseSchema,
} from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import {
  agendaDeHoje,
  agendaDoDia,
  agendaDoMes,
  converterItem,
  criarItem,
  desvincularHabito,
  editarItem,
  excluirItem,
  obterItem,
  registrarOcorrencia,
  vincularHabito,
} from "../dominio/agenda/index.js";
import { validarSaida } from "../lib/saida.js";
import { contexto } from "./autenticacao.js";

/** Hoje, agenda, itens e registros (atrás do login). Só validam, chamam o domínio e devolvem. */
export async function rotasDaAgenda(app: FastifyInstance): Promise<void> {
  app.get("/today", async (request) => validarSaida(todayResponseSchema, await agendaDeHoje(contexto(request))));

  app.get("/agenda/day", async (request) => {
    const { date } = dayQuerySchema.parse(request.query);
    return validarSaida(dayResponseSchema, await agendaDoDia(contexto(request), date));
  });

  app.get("/agenda/month", async (request) => {
    const { month } = agendaMonthQuerySchema.parse(request.query);
    return validarSaida(agendaMonthResponseSchema, await agendaDoMes(contexto(request), month));
  });

  app.post("/items", async (request, reply) => {
    const entrada = createItemRequestSchema.parse(request.body);
    const item = await criarItem(contexto(request), entrada);
    return reply.status(201).send(validarSaida(itemResponseSchema, { item }));
  });

  app.get("/items/:id", async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    return validarSaida(itemResponseSchema, { item: await obterItem(contexto(request), id) });
  });

  app.patch("/items/:id", async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    const entrada = updateItemRequestSchema.parse(request.body);
    return validarSaida(updateItemResponseSchema, await editarItem(contexto(request), id, entrada));
  });

  app.delete("/items/:id", async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    const pedido = deleteItemQuerySchema.parse(request.query);
    return validarSaida(deleteItemResponseSchema, await excluirItem(contexto(request), id, pedido));
  });

  app.post("/items/:id/convert", async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    const entrada = convertItemRequestSchema.parse(request.body);
    return validarSaida(itemResponseSchema, { item: await converterItem(contexto(request), id, entrada) });
  });

  app.put("/items/:id/links/:habitId", async (request) => {
    const { id, habitId } = linkParamsSchema.parse(request.params);
    const { difficulty } = linkUpsertRequestSchema.parse(request.body);
    return validarSaida(itemResponseSchema, { item: await vincularHabito(contexto(request), id, habitId, difficulty) });
  });

  app.delete("/items/:id/links/:habitId", async (request) => {
    const { id, habitId } = linkParamsSchema.parse(request.params);
    return validarSaida(itemResponseSchema, { item: await desvincularHabito(contexto(request), id, habitId) });
  });

  app.put("/items/:id/occurrences/:date/record", async (request) => {
    const { id, date } = occurrenceParamsSchema.parse(request.params);
    const { status } = recordRequestSchema.parse(request.body);
    return validarSaida(recordResponseSchema, await registrarOcorrencia(contexto(request), id, date, status));
  });

  app.delete("/items/:id/occurrences/:date/record", async (request) => {
    const { id, date } = occurrenceParamsSchema.parse(request.params);
    return validarSaida(recordResponseSchema, await registrarOcorrencia(contexto(request), id, date, null));
  });
}
