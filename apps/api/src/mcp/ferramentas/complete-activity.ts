import { recordResponseSchema } from "@lifelogs/shared";
import { registrarOcorrencia } from "../../dominio/agenda/index.js";
import { validarSaida } from "../../lib/saida.js";
import { dataDaOcorrenciaSchema, itemIdSchema } from "../entradas.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { textoDoRegistro } from "../formato.js";

export const completeActivity = definirFerramenta({
  nome: "complete_activity",
  titulo: "Concluir atividade",
  descricao:
    "Marca a ocorrência de uma atividade como feita e soma os pontos em cada hábito vinculado. " +
    "date = data original da ocorrência (o date= das leituras). Dia futuro é recusado. Hoje e ontem " +
    "contam para a ofensiva; antes disso só corrige o histórico. Evento usa check_in. Desfazer: undo_record.",
  entrada: { itemId: itemIdSchema, date: dataDaOcorrenciaSchema },
  tipo: "escrita",
  idempotente: true,
  async executar(ctx, a) {
    const r = validarSaida(recordResponseSchema, await registrarOcorrencia(ctx, a.itemId, a.date, "done"));
    return {
      id: a.itemId,
      texto: textoDoRegistro("Concluída", r, `Desfazer: undo_record(itemId=${a.itemId}, date=${a.date}).`),
    };
  },
});

export const registrarCompleteActivity = registrador(completeActivity);
