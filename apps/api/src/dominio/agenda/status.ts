import { regraViolada } from "../../lib/erros.js";
import type { DataCivil } from "../datas/index.js";
import type { Ocorrencia, RegistroDeOcorrencia, ResultadoDaOcorrencia, TipoDeItem } from "./tipos.js";

/**
 * Status de uma ocorrência (PROPOSTA §2, "o passado é visível"):
 * - atividade: concluída · faltou (dia passado sem conclusão) · pendente;
 * - evento: fui · não fui · sem registro (dia passado sem check-in) · pendente.
 * "Faltou" e "sem registro" não são gravados: saem da ausência de registro.
 * Uma ocorrência é passada quando o último dia que ela toca já acabou.
 */
export type StatusDaOcorrencia =
  | "pendente"
  | "concluida"
  | "faltou"
  | "fui"
  | "naoFui"
  | "semRegistro";

export function statusDaOcorrencia(
  ocorrencia: Pick<Ocorrencia, "tipo" | "ultimoDia">,
  registro: Pick<RegistroDeOcorrencia, "resultado"> | null,
  hoje: DataCivil,
): StatusDaOcorrencia {
  if (registro) return registro.resultado;
  if (ocorrencia.ultimoDia >= hoje) return "pendente";
  return ocorrencia.tipo === "atividade" ? "faltou" : "semRegistro";
}

/** Resultados que cada tipo aceita: atividade conclui; evento recebe check-in. */
export const RESULTADOS_POR_TIPO: Record<TipoDeItem, readonly ResultadoDaOcorrencia[]> = {
  atividade: ["concluida"],
  evento: ["fui", "naoFui"],
};

/** Só "concluída" e "fui" pontuam. "Não fui" só não pontua (decisão §9.2). */
export const resultadoPontua = (r: ResultadoDaOcorrencia): boolean => r !== "naoFui";

/**
 * Confere se dá para registrar `resultado` nesta ocorrência hoje: o tipo tem de
 * aceitar o resultado, e a ocorrência não pode ser de um dia futuro.
 */
export function validarRegistro(
  ocorrencia: Pick<Ocorrencia, "tipo" | "data">,
  resultado: ResultadoDaOcorrencia,
  hoje: DataCivil,
): void {
  if (!RESULTADOS_POR_TIPO[ocorrencia.tipo].includes(resultado)) {
    throw regraViolada(
      ocorrencia.tipo === "atividade"
        ? "Atividade se conclui; check-in (fui / não fui) é de evento."
        : "Evento recebe check-in (fui / não fui), não conclusão.",
    );
  }
  if (ocorrencia.data > hoje) {
    throw regraViolada("Ainda não dá para registrar uma ocorrência de dia futuro.");
  }
}
