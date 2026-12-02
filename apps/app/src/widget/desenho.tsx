import type { WidgetInfo } from "react-native-android-widget";

import { fusoDoUsuario } from "@/lib/relogio";

import type { Situacao } from "./estado";
import { CLASSE_DO_PROVEDOR, moduloAlarme } from "./nativo";
import { proximaVirada } from "./periodo";
import { prepararWidgets } from "./preparar";
import { WidgetOfensiva } from "./WidgetOfensiva";

/**
 * O que a tarefa do widget e o app têm em comum: montar o JSX de uma situação e agendar a
 * próxima troca de período. Importa a biblioteca nativa (via WidgetOfensiva): carregar só
 * com `require` depois de `widgetDisponivel()`.
 */

export function tamanhoDe(info: WidgetInfo) {
  return { largura: info.width, altura: info.height, escalaDaFonte: info.screenInfo?.fontScale ?? 1 };
}

export async function elementoDoWidget(situacao: Situacao, info: WidgetInfo) {
  const [layout] = await prepararWidgets(situacao, [tamanhoDe(info)]);
  return <WidgetOfensiva layout={layout!} />;
}

/**
 * Alarme inexato para a próxima virada (05:00, 12:00, 18:00 e 00:00 no fuso do usuário),
 * reagendado a cada desenho (§2.10). Janela de 5 min; 30 s depois da virada, para cair já no
 * período novo. Sem o módulo nativo, fica a atualização periódica de 30 min.
 */
export function agendarProximaVirada(situacao: Situacao): void {
  const leitura = situacao.tipo === "dados" ? situacao.leitura : situacao.tipo === "erro" ? situacao.cache : null;
  const fuso = leitura?.fuso || fusoDoUsuario();
  try {
    moduloAlarme()?.agendar(proximaVirada(new Date(), fuso).getTime() + 30_000, CLASSE_DO_PROVEDOR);
  } catch {
    // sem alarme, a periódica de 30 min corrige
  }
}
