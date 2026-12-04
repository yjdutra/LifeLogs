import { isRunningInExpoGo } from "expo";
import { Platform } from "react-native";

/**
 * O `expo-notifications`, só onde o push funciona: APK/dev build no Android. No web, no iOS
 * (fora da v1) e no Expo Go (que não recebe push desde o SDK 53) devolve `null` e o app
 * segue sem notificações, em silêncio. Carregado com `require` para o Expo Go nem importar
 * o módulo (o import já loga um aviso lá).
 */
type ModuloDeNotificacoes = typeof import("expo-notifications");

let carregado: ModuloDeNotificacoes | null | undefined;

export function notificacoesNativas(): ModuloDeNotificacoes | null {
  if (carregado !== undefined) return carregado;
  carregado = null;
  if (Platform.OS !== "android" || isRunningInExpoGo()) return carregado;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    carregado = require("expo-notifications") as ModuloDeNotificacoes;
  } catch (e) {
    logDev("expo-notifications indisponível", e);
  }
  return carregado;
}

/** Falha silenciosa: só aparece no log de desenvolvimento. */
export function logDev(...args: unknown[]): void {
  if (__DEV__) console.log("[notificações]", ...args);
}
