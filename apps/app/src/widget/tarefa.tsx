import type { TodayResponse } from "@lifelogs/shared";
import type { WidgetTaskHandlerProps } from "react-native-android-widget";

import { armazenamentoSeguro } from "@/api/armazenamento";
import { cliente } from "@/api/cliente";
import { ROTAS } from "@/api/contrato";

import { gravarLeitura, lerLeitura } from "./armazenamento";
import { buscarSituacao } from "./buscar";
import { agendarProximaVirada, elementoDoWidget } from "./desenho";
import type { Situacao } from "./estado";

/**
 * Tarefa em segundo plano do widget (HeadlessJS da biblioteca): roda quando o widget é
 * colocado, na atualização periódica (30 min), no alarme da troca de período e quando o
 * sistema pede. O toque não passa por aqui: `OPEN_URI` abre o app direto.
 */
export async function tarefaDoWidget({ widgetInfo, widgetAction, renderWidget }: WidgetTaskHandlerProps): Promise<void> {
  if (widgetAction === "WIDGET_DELETED" || widgetAction === "WIDGET_CLICK") return;
  const desenhar = async (s: Situacao) => renderWidget(await elementoDoWidget(s, widgetInfo));
  try {
    const cache = await lerLeitura();
    // Recém-colocado e sem cache: "Carregando…" enquanto a API responde (§2.11).
    if (!cache) await desenhar({ tipo: "carregando" });
    const situacao = await buscarSituacao(cache, {
      temSessao: async () => cliente.temAccessToken() || (await armazenamentoSeguro.ler()) !== null,
      buscarHoje: () => cliente.requisitar<TodayResponse>(ROTAS.hoje),
    });
    if (situacao.tipo === "dados") await gravarLeitura(situacao.leitura);
    await desenhar(situacao);
    agendarProximaVirada(situacao);
  } catch {
    // Nunca deixa a tarefa falhar sem desenhar nada.
    await desenhar({ tipo: "erro", cache: null }).catch(() => undefined);
  }
}
