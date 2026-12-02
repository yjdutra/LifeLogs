import type { LucideIcon } from "lucide-react-native";
import { Pressable, View } from "react-native";

import { useTema } from "@/tema/TemaProvider";
import { espaco, raio, TOQUE_MINIMO } from "@/tema/tokens";

import { Texto } from "./Texto";

export interface BotaoProps {
  texto: string;
  aoTocar?: () => void;
  variante?: "primario" | "secundario" | "texto";
  icone?: LucideIcon;
  desabilitado?: boolean;
  dica?: string;
}

export function Botao({ texto, aoTocar, variante = "primario", icone: Icone, desabilitado, dica }: BotaoProps) {
  const { cores } = useTema();
  const fundo =
    variante === "primario" ? cores.acento : variante === "secundario" ? cores.chipFundo : "transparent";
  const corTexto =
    variante === "primario" ? cores.sobreAcento : variante === "secundario" ? cores.texto : cores.acento;
  return (
    <Pressable
      onPress={aoTocar}
      disabled={desabilitado || !aoTocar}
      accessibilityRole="button"
      accessibilityLabel={texto}
      accessibilityHint={dica}
      accessibilityState={{ disabled: !!desabilitado }}
      style={({ pressed }) => ({
        minHeight: TOQUE_MINIMO,
        paddingHorizontal: variante === "texto" ? espaco[2] : espaco[5],
        borderRadius: raio.pill,
        backgroundColor: fundo,
        alignItems: "center",
        justifyContent: "center",
        opacity: desabilitado ? 0.4 : pressed ? 0.8 : 1,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[2] }}>
        {Icone ? <Icone size={18} color={corTexto} strokeWidth={2} /> : null}
        <Texto variante="corpoForte" cor={corTexto}>
          {texto}
        </Texto>
      </View>
    </Pressable>
  );
}

/** Botão só de ícone, com área de toque de 48 dp. */
export function BotaoIcone({
  icone: Icone,
  rotulo,
  aoTocar,
  cor,
  tamanho = 22,
  desabilitado,
}: {
  icone: LucideIcon;
  rotulo: string;
  aoTocar?: () => void;
  cor?: string;
  tamanho?: number;
  desabilitado?: boolean;
}) {
  const { cores } = useTema();
  return (
    <Pressable
      onPress={aoTocar}
      disabled={desabilitado || !aoTocar}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={{ disabled: !!desabilitado }}
      hitSlop={4}
      style={({ pressed }) => ({
        width: TOQUE_MINIMO,
        height: TOQUE_MINIMO,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: raio.pill,
        opacity: desabilitado ? 0.3 : pressed ? 0.6 : 1,
      })}
    >
      <Icone size={tamanho} color={cor ?? cores.texto} strokeWidth={2} />
    </Pressable>
  );
}
