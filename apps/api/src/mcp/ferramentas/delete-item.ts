import { deleteItemQuerySchema, deleteItemResponseSchema } from "@lifelogs/shared";
import { z } from "zod";
import { excluirItem, lerOcorrencia, obterItem } from "../../dominio/agenda/index.js";
import { ErroDeDominio } from "../../lib/erros.js";
import { validarSaida } from "../../lib/saida.js";
import { dataDaOcorrenciaSchema, escopoSchema, itemIdSchema } from "../entradas.js";
import { definirFerramenta, Recusa, registrador } from "../ferramenta.js";
import { dia } from "../formato.js";

/** Comparação de título tolerante a caixa, espaços e forma Unicode (não a acentos). */
const normalizar = (t: string) => t.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");

export const deleteItem = definirFerramenta({
  nome: "delete_item",
  titulo: "Excluir item da agenda",
  descricao:
    "Exclui um evento ou atividade. Exige o título exato do item (leia antes com get_today ou " +
    "list_agenda): se não conferir com o itemId, nada é apagado. Em série: occurrenceDate + scope " +
    "this (cancela só esta ocorrência), following (encerra a série antes dela) ou all (apaga o item " +
    "inteiro). Item único: apaga o item. Pontos já ganhos ficam no histórico; ocorrências registradas " +
    "que saem desfazem os pontos (dias congelados não mudam a ofensiva).",
  entrada: {
    itemId: itemIdSchema,
    title: z.string().min(1).describe("Título do item, como aparece na leitura (confere antes de apagar)."),
    occurrenceDate: dataDaOcorrenciaSchema.optional(),
    scope: escopoSchema.optional(),
  },
  tipo: "exclusao",
  async executar(ctx, a) {
    const item = await obterItem(ctx, a.itemId);
    const titulos = [item.title];
    if (a.occurrenceDate !== undefined) {
      try {
        titulos.push((await lerOcorrencia(ctx, a.itemId, a.occurrenceDate)).title);
      } catch (erro) {
        if (!(erro instanceof ErroDeDominio && erro.code === "NOT_FOUND")) throw erro;
      }
    }
    if (!titulos.some((t) => normalizar(t) === normalizar(a.title))) {
      throw new Recusa(
        `o título informado não confere com o itemId=${a.itemId}. Leia o item com get_today ou ` +
          "list_agenda e repita com o título exato.",
      );
    }
    const pedido = deleteItemQuerySchema.parse({ scope: a.scope, occurrenceDate: a.occurrenceDate });
    const r = validarSaida(deleteItemResponseSchema, await excluirItem(ctx, a.itemId, pedido));
    const nome = `"${item.title}" (itemId=${a.itemId})`;
    let texto: string;
    if (r.itemDeleted) texto = `Apagado: ${nome}, inteiro. Pontos já ganhos ficam no histórico.`;
    else if (pedido.scope === "following") {
      texto = `Série ${nome} encerrada: a partir de ${dia(a.occurrenceDate!)} não repete mais.`;
    } else texto = `Cancelada a ocorrência de ${dia(a.occurrenceDate!)} em ${nome}; o resto da série continua.`;
    return { id: a.itemId, texto };
  },
});

export const registrarDeleteItem = registrador(deleteItem);
