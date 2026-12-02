import { widgetDisponivel } from "./nativo";

/**
 * Registra a tarefa do widget no carregamento do bundle (index.ts). Fora do APK não faz nada,
 * e a biblioteca nem é carregada.
 */
export function registrarWidget(): void {
  if (!widgetDisponivel()) return;
  const { registerWidgetTaskHandler } = require("react-native-android-widget") as typeof import("react-native-android-widget");
  const { tarefaDoWidget } = require("./tarefa") as typeof import("./tarefa");
  registerWidgetTaskHandler(tarefaDoWidget);
}
