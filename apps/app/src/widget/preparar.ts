import { fusoDoUsuario } from "@/lib/relogio";

import { lerSorteio, gravarSorteio } from "./armazenamento";
import type { ArteId } from "./catalogo";
import { resolverExibicao, type Situacao } from "./estado";
import { montarLayout, type LayoutDoWidget, type TamanhoDoWidget } from "./layout";
import { sortearArte } from "./sorteio";

/**
 * Situação → layout pronto, com o sorteio guardado. O app e a tarefa do widget rodam no mesmo
 * JS; a fila evita que duas renderizações seguidas leiam o mapa antes da outra gravar.
 */

let fila: Promise<unknown> = Promise.resolve();

function emFila<T>(tarefa: () => Promise<T>): Promise<T> {
  const proxima = fila.then(tarefa, tarefa);
  fila = proxima.catch(() => undefined);
  return proxima;
}

/** Vários widgets (ou tamanhos) da mesma vez: um sorteio só, e um layout para cada tamanho. */
export function prepararWidgets(
  situacao: Situacao,
  tamanhos: TamanhoDoWidget[],
  agora: Date = new Date(),
): Promise<LayoutDoWidget[]> {
  return emFila(async () => {
    const exibicao = resolverExibicao(situacao, agora, fusoDoUsuario());
    let arte: ArteId = "neutra";
    if (exibicao.tipo === "ofensiva") {
      const guardado = await lerSorteio();
      const r = sortearArte(guardado, exibicao.hoje, exibicao.estado, exibicao.periodo);
      arte = r.arte;
      if (JSON.stringify(r.mapa) !== JSON.stringify(guardado)) await gravarSorteio(r.mapa);
    }
    return tamanhos.map((t) => montarLayout(exibicao, arte, t));
  });
}
