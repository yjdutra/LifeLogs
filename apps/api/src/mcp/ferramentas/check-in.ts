import { recordResponseSchema } from "@lifelogs/shared";
import { z } from "zod";
import { registrarOcorrencia } from "../../dominio/agenda/index.js";
import { validarSaida } from "../../lib/saida.js";
import { dataDaOcorrenciaSchema, itemIdSchema } from "../entradas.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { textoDoRegistro } from "../formato.js";

export const checkIn = definirFerramenta({
  nome: "check_in",
  titulo: "Check-in de evento",
  descricao:
    "Registra se o usuário foi ao evento: result=went (fui: pontua nos hábitos vinculados) ou " +
    "missed (não fui: só não pontua). date = data original da ocorrência. Dia futuro é recusado. " +
    "Hoje e ontem contam para a ofensiva; antes disso só corrige o histórico. Atividade usa " +
    "complete_activity. Trocar fui ↔ não fui: chame de novo. Desfazer: undo_record.",
  entrada: {
    itemId: itemIdSchema,
    date: dataDaOcorrenciaSchema,
    result: z.enum(["went", "missed"]).describe("went = fui · missed = não fui."),
  },
  tipo: "escrita",
  idempotente: true,
  async executar(ctx, a) {
    const r = validarSaida(recordResponseSchema, await registrarOcorrencia(ctx, a.itemId, a.date, a.result));
    return {
      id: a.itemId,
      texto: textoDoRegistro(
        a.result === "went" ? "Check-in: fui" : "Check-in: não fui",
        r,
        `Desfazer: undo_record(itemId=${a.itemId}, date=${a.date}).`,
      ),
    };
  },
});

export const registrarCheckIn = registrador(checkIn);
