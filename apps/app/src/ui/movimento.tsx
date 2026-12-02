import { type ReactNode, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing } from "react-native";

/** "Reduzir movimento" do sistema (§8.8): com ele ligado, só troca de cor. */
export function useReduzirMovimento(): boolean {
  const [reduzir, setReduzir] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduzir)
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduzir);
    return () => sub.remove();
  }, []);
  return reduzir;
}

/**
 * Escala 1 → 1,15 → 1 em 300 ms quando `gatilho` passa a verdadeiro (ofensiva mantida, §8.3).
 * Fica fora dos componentes de widget: eles continuam estáticos e esta capa só existe no app.
 */
export function Pulsar({ gatilho, children }: { gatilho: boolean; children: ReactNode }) {
  const escala = useRef(new Animated.Value(1)).current;
  const anterior = useRef(gatilho);
  const reduzir = useReduzirMovimento();

  useEffect(() => {
    if (gatilho && !anterior.current && !reduzir) {
      Animated.sequence([
        Animated.timing(escala, {
          toValue: 1.15,
          duration: 150,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(escala, {
          toValue: 1,
          duration: 150,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    }
    anterior.current = gatilho;
  }, [gatilho, escala, reduzir]);

  return <Animated.View style={{ transform: [{ scale: escala }] }}>{children}</Animated.View>;
}
