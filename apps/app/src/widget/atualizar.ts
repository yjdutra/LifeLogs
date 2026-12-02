import { gravarLeitura, limparTudo } from "./armazenamento";
import type { LeituraDaOfensiva, Situacao } from "./estado";
import { NOME_DO_WIDGET, widgetDisponivel } from "./nativo";

/**
 * O app avisa o widget (§2.10 e §2.12): logo depois de cada registro (primeiro com o valor
 * otimista, depois com o que a API devolver), quando o dia carrega ou volta a conexão, e ao
 * sair da conta. Fora do APK (Expo Go, web, Jest) não faz nada.
 */

async function redesenhar(situacao: Situacao): Promise<void> {
  // Só aqui a biblioteca nativa entra: depois de conferir que ela existe no binário.
  const { requestWidgetUpdate } = require("react-native-android-widget") as typeof import("react-native-android-widget");
  const desenho = require("./desenho") as typeof import("./desenho");
  await requestWidgetUpdate({
    widgetName: NOME_DO_WIDGET,
    renderWidget: (info) => desenho.elementoDoWidget(situacao, info),
  });
  desenho.agendarProximaVirada(situacao);
}

/** A leitura que o app tem agora (do servidor ou otimista) vira o widget e o cache dele. */
export function mostrarNoWidget(leitura: LeituraDaOfensiva): void {
  if (!widgetDisponivel()) return;
  void (async () => {
    await gravarLeitura(leitura);
    await redesenhar({ tipo: "dados", leitura });
  })().catch(() => undefined);
}

/** Saiu da conta: o widget esquece a ofensiva e pede para entrar. */
export function esquecerNoWidget(): void {
  if (!widgetDisponivel()) return;
  void (async () => {
    await limparTudo();
    await redesenhar({ tipo: "semSessao" });
  })().catch(() => undefined);
}
