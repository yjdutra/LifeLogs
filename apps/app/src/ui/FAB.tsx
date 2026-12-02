import { Plus } from "lucide-react-native";
import { Pressable } from "react-native";

import { useTema } from "@/tema/TemaProvider";
import { espaco, raio } from "@/tema/tokens";

/** Botão flutuante de 56 dp no acento (§4). */
export function FAB({ rotulo, aoTocar }: { rotulo: string; aoTocar: () => void }) {
  const { cores, sombras } = useTema();
  return (
    <Pressable
      onPress={aoTocar}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      style={({ pressed }) => ({
        position: "absolute",
        right: espaco.margem,
        bottom: espaco.margem,
        width: 56,
        height: 56,
        borderRadius: raio.pill,
        backgroundColor: cores.acento,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.85 : 1,
        ...sombras.folha,
      })}
    >
      <Plus size={26} color={cores.sobreAcento} strokeWidth={2.5} />
    </Pressable>
  );
}
