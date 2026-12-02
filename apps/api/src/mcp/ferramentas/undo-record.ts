import { recordResponseSchema } from "@lifelogs/shared";
import { registrarOcorrencia } from "../../dominio/agenda/index.js";
import { validarSaida } from "../../lib/saida.js";
import { dataDaOcorrenciaSchema, itemIdSchema } from "../entradas.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { textoDoRegistro } from "../formato.js";

export const undoRecord = definirFerramenta({
  nome: "undo_record",
  titulo: "Desfazer registro",
  descricao:
    "Desfaz a conclusão ou o check-in de uma ocorrência e tira os pontos dela. Num dia já congelado " +
    "(antes de ontem), corrige o histórico de pontos sem mudar a ofensiva daquele dia. Sem registro: " +
    "não faz nada.",
  entrada: { itemId: itemIdSchema, date: dataDaOcorrenciaSchema },
  tipo: "escrita",
  idempotente: true,
  async executar(ctx, a) {
    const r = validarSaida(recordResponseSchema, await registrarOcorrencia(ctx, a.itemId, a.date, null));
    return {
      id: a.itemId,
      texto: textoDoRegistro("Registro desfeito", r, "Registrar de novo: complete_activity ou check_in."),
    };
  },
});

export const registrarUndoRecord = registrador(undoRecord);
