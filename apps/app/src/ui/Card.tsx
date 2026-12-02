import type { ReactNode } from "react";
import { Pressable, type StyleProp, View, type ViewStyle } from "react-native";

import { useTema } from "@/tema/TemaProvider";
import { espaco, raio } from "@/tema/tokens";

export interface CardProps {
  children: ReactNode;
  aoTocar?: () => void;
  rotulo?: string;
  elevado?: boolean;
  estilo?: StyleProp<ViewStyle>;
}

/** Superfície de card: no escuro, borda de 1 px; no claro, sombra (§7.3). */
export function Card({ children, aoTocar, rotulo, elevado, estilo }: CardProps) {
  const { cores, sombras, esquema } = useTema();
  const base: ViewStyle = {
    backgroundColor: elevado ? cores.superficieElevada : cores.superficie,
    borderRadius: raio.md,
    padding: espaco.paddingCard,
    borderWidth: esquema === "escuro" ? 1 : 0,
    borderColor: cores.borda,
    ...sombras.card,
  };
  if (!aoTocar) return <View style={[base, estilo]}>{children}</View>;
  return (
    <Pressable
      onPress={aoTocar}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      style={({ pressed }) => [base, pressed && { opacity: 0.85 }, estilo]}
    >
      {children}
    </Pressable>
  );
}
