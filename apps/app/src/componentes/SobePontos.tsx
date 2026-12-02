import { useEffect, useRef } from "react";
import { Animated, View } from "react-native";

import { useTema } from "@/tema/TemaProvider";
import { type CorHabito, coresHabito, espaco, raio } from "@/tema/tokens";
import { useReduzirMovimento } from "@/ui/movimento";
import { Texto } from "@/ui/Texto";

export interface PontoSubindo {
  habitoNome: string;
  cor: CorHabito;
  pontos: number;
}

/**
 * O chip "+2" que sobe ao concluir (§8.1, 600 ms), um por hábito vinculado.
 * Só no app: fica por cima do ItemDoDia, que continua estático.
 */
export function SobePontos({ pontos }: { pontos: readonly PontoSubindo[] }) {
  const { cores } = useTema();
  const reduzir = useReduzirMovimento();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 600, useNativeDriver: true }).start();
  }, [v]);
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", right: espaco[3], top: 0, flexDirection: "row", gap: espaco[1] }}
    >
      {pontos.map((p) => (
        <Animated.View
          key={p.habitoNome}
          style={{
            opacity: v.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
            transform: reduzir
              ? []
              : [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, -18] }) }],
            backgroundColor: cores.superficieElevada,
            borderColor: coresHabito[p.cor],
            borderWidth: 1.5,
            borderRadius: raio.pill,
            paddingHorizontal: espaco[2],
            paddingVertical: 2,
          }}
        >
          <Texto variante="micro" cor={coresHabito[p.cor]} numerico>
            +{p.pontos} {p.habitoNome}
          </Texto>
        </Animated.View>
      ))}
    </View>
  );
}
