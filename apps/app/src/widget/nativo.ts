import { requireOptionalNativeModule } from "expo";
import { NativeModules, Platform, TurboModuleRegistry } from "react-native";

/**
 * Pontes nativas do widget, sempre opcionais: no Expo Go, no web e no Jest elas não existem,
 * e o app tem de seguir igual. Por isso a biblioteca `react-native-android-widget` só é
 * carregada (`require`) depois de conferir que o módulo nativo dela está no binário: o índice
 * dela pede o TurboModule com `getEnforcing`, que derrubaria o Expo Go na importação.
 */

export const NOME_DO_WIDGET = "Ofensiva";

/** Classe do AppWidgetProvider gerada pelo config plugin (`<package>.widget.<nome>`). */
export const CLASSE_DO_PROVEDOR = `com.yjdutra.lifelogs.widget.${NOME_DO_WIDGET}`;

export function widgetDisponivel(): boolean {
  if (Platform.OS !== "android") return false;
  try {
    return TurboModuleRegistry.get("AndroidWidget") != null || NativeModules.AndroidWidget != null;
  } catch {
    return false;
  }
}

interface ModuloAlarme {
  /** Agenda (substituindo o anterior) uma atualização do widget perto de `emMillis` (janela de 5 min). */
  agendar(emMillis: number, classeDoProvedor: string): boolean;
}

/** O módulo local `modules/alarme-widget` (AlarmManager), ou null fora do APK. */
export function moduloAlarme(): ModuloAlarme | null {
  if (Platform.OS !== "android") return null;
  try {
    return requireOptionalNativeModule<ModuloAlarme>("AlarmeWidget");
  } catch {
    return null;
  }
}
