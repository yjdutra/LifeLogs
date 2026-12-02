import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

/** Háptico de §8. No web não há motor de vibração útil: vira no-op. */
const ativo = Platform.OS !== "web";

export const haptico = {
  leve() {
    if (ativo) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  },
  sucesso() {
    if (ativo) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    }
  },
  erro() {
    if (ativo) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
    }
  },
};
