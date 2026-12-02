import { regraViolada } from "../../lib/erros.js";
import type { DataCivil } from "../datas/index.js";
import { DURACAO_PADRAO_MINUTOS, prepararItem } from "./item.js";
import type {
  Excecao,
  ItemDeAgenda,
  RegistroDeOcorrencia,
  ResultadoDaOcorrencia,
  TipoDeItem,
} from "./tipos.js";

/**
 * Converter evento ↔ atividade vale para o item inteiro (a série toda). O dia e a
 * hora ficam; muda só o que o tipo exige:
 * - evento → atividade: perde a duração; dia inteiro vira "sem hora" (um dia só).
 *   Check-in "fui" vira "concluída"; "não fui" é removido (atividade não tem esse
 *   estado: o dia passa a "faltou"). Nenhum dos dois mexe em pontos ("não fui" não tinha).
 * - atividade → evento: com hora, ganha a duração pedida (padrão 60 min); sem hora,
 *   vira dia inteiro. "Concluída" vira "fui", com os mesmos pontos.
 */
export interface PlanoDeConversao {
  item: ItemDeAgenda;
  /** Exceções com horário ajustado ao tipo novo (só as que mudaram). */
  excecoesAlteradas: Excecao[];
  registros: { dataOcorrencia: DataCivil; resultado: ResultadoDaOcorrencia | null }[];
}

const MAPA: Record<TipoDeItem, Record<ResultadoDaOcorrencia, ResultadoDaOcorrencia | null>> = {
  atividade: { fui: "concluida", naoFui: null, concluida: "concluida" },
  evento: { concluida: "fui", fui: "fui", naoFui: "naoFui" },
};

export function planejarConversao(
  item: ItemDeAgenda,
  excecoes: readonly Excecao[],
  registros: readonly RegistroDeOcorrencia[],
  para: TipoDeItem,
  opcoes: { duracaoMinutos?: number } = {},
): PlanoDeConversao {
  if (item.tipo === para) {
    throw regraViolada(para === "evento" ? "O item já é um evento." : "O item já é uma atividade.");
  }
  const duracao = opcoes.duracaoMinutos ?? DURACAO_PADRAO_MINUTOS;
  const comHora = (hora: number | null) => (para === "evento" && hora !== null ? duracao : null);

  const { id, ...resto } = item;
  const convertido = prepararItem({
    ...resto,
    tipo: para,
    duracaoMinutos: comHora(item.horaInicio),
    duracaoDias: 1,
  });

  const excecoesAlteradas = excecoes
    .filter((e) => e.movida !== null)
    .map((e) => ({ ...e, movida: { ...e.movida!, duracaoMinutos: comHora(e.movida!.horaInicio) } }));

  return {
    item: { ...convertido, id },
    excecoesAlteradas,
    registros: registros
      .filter((r) => MAPA[para][r.resultado] !== r.resultado)
      .map((r) => ({ dataOcorrencia: r.dataOcorrencia, resultado: MAPA[para][r.resultado] })),
  };
}
