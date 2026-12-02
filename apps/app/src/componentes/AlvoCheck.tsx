import { Check, Clock } from "lucide-react-native";
import { Pressable, View } from "react-native";

import { useTema } from "@/tema/TemaProvider";
import { TOQUE_MINIMO } from "@/tema/tokens";

export interface AlvoCheckProps {
  marcado: boolean;
  /** Cor da dificuldade, ou cinza sem hábito. */
  corBorda?: string;
  pendenteSync?: boolean;
  desabilitado?: boolean;
  aoTocar?: () => void;
  rotulo: string;
}

/** Alvo de concluir: 28 dp visuais, 48 dp de toque. Marcado = círculo cheio com check. */
export function AlvoCheck({ marcado, corBorda, pendenteSync, desabilitado, aoTocar, rotulo }: AlvoCheckProps) {
  const { cores } = useTema();
  const cor = corBorda ?? cores.textoTerciario;
  return (
    <Pressable
      onPress={aoTocar}
      disabled={desabilitado || !aoTocar}
      accessibilityRole="checkbox"
      accessibilityLabel={rotulo}
      accessibilityState={{ checked: marcado, disabled: !!desabilitado }}
      style={{
        width: TOQUE_MINIMO,
        height: TOQUE_MINIMO,
        alignItems: "center",
        justifyContent: "center",
        opacity: desabilitado ? 0.35 : 1,
      }}
    >
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: 14,
          borderWidth: marcado ? 0 : 2,
          borderColor: cor,
          backgroundColor: marcado ? cor : "transparent",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {marcado ? <Check size={18} color={cores.fundo} strokeWidth={3} /> : null}
      </View>
      {pendenteSync ? (
        <View style={{ position: "absolute", right: 6, bottom: 6, backgroundColor: cores.superficie, borderRadius: 8 }}>
          <Clock size={12} color={cores.textoSecundario} strokeWidth={2} />
        </View>
      ) : null}
    </Pressable>
  );
}
