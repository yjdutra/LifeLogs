import { convertItemRequestSchema, itemSchema } from "@lifelogs/shared";
import { z } from "zod";
import { converterItem } from "../../dominio/agenda/index.js";
import { validarSaida } from "../../lib/saida.js";
import { itemIdSchema } from "../entradas.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { linhaDoItem } from "../formato.js";

export const convertItem = definirFerramenta({
  nome: "convert_item",
  titulo: "Converter evento ↔ atividade",
  descricao:
    "Troca o tipo do item (a série toda): to=activity (evento vira atividade; \"fui\" vira concluída) " +
    "ou to=event (atividade vira evento; concluída vira \"fui\"; durationMinutes padrão 60 se tiver hora).",
  entrada: {
    itemId: itemIdSchema,
    to: z.enum(["event", "activity"]),
    durationMinutes: z.number().int().min(1).max(1440).optional(),
  },
  tipo: "escrita",
  async executar(ctx, a) {
    const entrada = convertItemRequestSchema.parse({ to: a.to, durationMinutes: a.durationMinutes });
    const item = validarSaida(itemSchema, await converterItem(ctx, a.itemId, entrada));
    return { id: item.id, texto: `Convertido: ${linhaDoItem(item)}` };
  },
});

export const registrarConvertItem = registrador(convertItem);
