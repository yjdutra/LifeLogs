import type { RecordRequest, RecordResponse } from "@lifelogs/shared";
import { naoEncontrado } from "../../lib/erros.js";
import { emTransacao, paraData } from "../banco/index.js";
import type { ContextoDoUsuario } from "../conta/contexto.js";
import type { DataCivil } from "../datas/index.js";
import { hojeDoUsuario, planejarRegistro } from "../habitos/pontuacao.js";
import { resumosDosHabitos } from "../habitos/repositorio.js";
import { excecaoDoBanco, itemDoBanco, ocorrenciaParaApi, RESULTADO_DA_API } from "./api.js";
import { dataEfetiva, expandirOcorrencias } from "./ocorrencias.js";
import {
  aplicarPlanoDePontos,
  desfazerPontos,
  INCLUIR_PONTOS,
  itemDoUsuario,
  pontosGravados,
} from "./repositorio.js";
import { validarRegistro } from "./status.js";

/**
 * Registrar (concluir, fui, não fui) ou desfazer uma ocorrência (`planejarRegistro`).
 * - dia futuro é recusado; hoje e ontem contam para a ofensiva ("só ontem recupera");
 *   antes disso, o registro corrige status e histórico sem mexer em ofensiva e recordes;
 * - desfazer num dia já congelado desliga e marca os pontos que contavam (a ofensiva
 *   daquele dia não muda) ANTES de apagar o registro.
 * Devolve a ocorrência e os hábitos dela atualizados (pontos, meta, ofensiva).
 */
export async function registrarOcorrencia(
  ctx: ContextoDoUsuario,
  itemId: string,
  dataOriginal: DataCivil,
  status: RecordRequest["status"] | null,
): Promise<RecordResponse> {
  return emTransacao(async (tx) => {
    const hoje = hojeDoUsuario(ctx.agora, ctx.fuso);
    const linha = await itemDoUsuario(tx, ctx, itemId);
    const item = itemDoBanco(linha);
    const excecoes = linha.excecoes.map(excecaoDoBanco);
    const data = dataEfetiva(item, excecoes, dataOriginal);
    if (data === null) throw naoEncontrado("Ocorrência não encontrada neste item.");

    const chave = { itemId_dataOcorrencia: { itemId, dataOcorrencia: paraData(dataOriginal) } };
    const registro = await tx.registroDeOcorrencia.findUnique({ where: chave, include: INCLUIR_PONTOS });
    const novo = status === null ? null : RESULTADO_DA_API[status];
    if (novo !== null) validarRegistro({ tipo: item.tipo, data }, novo, hoje);

    const titulo = excecoes.find((e) => e.dataOriginal === dataOriginal)?.titulo ?? item.titulo;
    const plano = planejarRegistro({
      atual: registro?.resultado ?? null,
      novo,
      vinculos: linha.vinculos.map((v) => ({
        habitoId: v.habitoId,
        dificuldade: v.dificuldade,
        habitoArquivado: v.habito.arquivadoEm !== null,
      })),
      pontosAtuais: registro ? pontosGravados(registro) : [],
      dataDosPontos: data,
      tituloDoItem: titulo,
      hoje,
    });

    if (plano.registro === "criar") {
      const criado = await tx.registroDeOcorrencia.create({
        data: {
          itemId,
          dataOcorrencia: paraData(dataOriginal),
          resultado: novo!,
          registradoEm: ctx.agora,
          registradoPorIa: ctx.porIa,
        },
      });
      await aplicarPlanoDePontos(tx, ctx, plano.pontos, criado.id);
    } else if (plano.registro === "atualizar" && registro) {
      await tx.registroDeOcorrencia.update({
        where: { id: registro.id },
        data: { resultado: novo!, registradoEm: ctx.agora, registradoPorIa: ctx.porIa },
      });
      await aplicarPlanoDePontos(tx, ctx, plano.pontos, registro.id);
    } else if (plano.registro === "apagar" && registro) {
      // Desliga/marca os pontos antes: o CASCADE do registro levaria os que o dia
      // congelado precisa manter.
      await desfazerPontos(tx, plano.pontos.desfazer, ctx.agora);
      await tx.registroDeOcorrencia.delete({ where: { id: registro.id } });
    }

    const [ocorrencia] = expandirOcorrencias(item, excecoes, data, data, ctx.fuso).filter(
      (o) => o.dataOriginal === dataOriginal,
    );
    if (!ocorrencia) throw new Error("Ocorrência sumiu depois do registro.");
    const depois = await tx.registroDeOcorrencia.findUnique({ where: chave });
    const habitos = new Set([
      ...linha.vinculos.map((v) => v.habitoId),
      ...(registro?.pontos.map((p) => p.habitoId) ?? []),
    ]);
    return {
      occurrence: ocorrenciaParaApi(ocorrencia, linha, depois, hoje),
      habits: await resumosDosHabitos(tx, ctx, [...habitos], hoje),
    };
  });
}
