import { Sparkles } from "lucide-react-native";
import { View } from "react-native";

import { useTema } from "@/tema/TemaProvider";
import { espaco, raio } from "@/tema/tokens";
import { Texto } from "@/ui/Texto";

export interface SeloIAProps {
  /** Só o `sparkles` roxo. */
  compacto?: boolean;
  agente?: string;
  /** "2 dez." */
  quando?: string;
  editadoDepois?: boolean;
}

export function SeloIA({ compacto = true, agente, quando, editadoDepois }: SeloIAProps) {
  const { cores } = useTema();
  if (compacto) {
    return (
      <View accessible accessibilityLabel="Criado por IA">
        <Sparkles size={14} color={cores.acento} strokeWidth={2} />
      </View>
    );
  }
  const partes = ["Criado por IA", agente, quando].filter(Boolean).join(" · ");
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: espaco[1],
        alignSelf: "flex-start",
        backgroundColor: cores.acentoSuave,
        borderRadius: raio.xs,
        paddingHorizontal: espaco[2],
        paddingVertical: 3,
      }}
    >
      <Sparkles size={14} color={cores.acento} strokeWidth={2} />
      <Texto variante="micro" cor="acento">
        {partes}
        {editadoDepois ? " · editado por você" : ""}
      </Texto>
    </View>
  );
}
