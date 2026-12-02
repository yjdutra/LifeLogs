import { Pressable, View } from "react-native";

import { PONTOS_DO_NIVEL, ROTULO_DO_NIVEL } from "@/logica/dificuldade";
import { useTema } from "@/tema/TemaProvider";
import { espaco, type NivelDificuldade, raio, TOQUE_MINIMO } from "@/tema/tokens";
import { Texto } from "@/ui/Texto";

export interface DificuldadeChipProps {
  nivel: NivelDificuldade;
  /** exibir: pips + rótulo · selecionar: alterna · registrar: "+2 Média" para registro avulso · pips: só os pips. */
  modo?: "exibir" | "selecionar" | "registrar" | "pips";
  selecionado?: boolean;
  aoTocar?: () => void;
  tamanho?: "sm" | "md";
}

/** Pips ●○○ / ●●○ / ●●● na cor do nível: a cor nunca aparece sozinha (§7.1). */
export function Pips({ nivel, tamanho = 6 }: { nivel: NivelDificuldade; tamanho?: number }) {
  const { cores } = useTema();
  const cor = cores.dificuldade[nivel].cor;
  const n = PONTOS_DO_NIVEL[nivel];
  return (
    <View
      accessible
      accessibilityLabel={`${ROTULO_DO_NIVEL[nivel]}, ${n} ${n === 1 ? "ponto" : "pontos"}`}
      style={{ flexDirection: "row", gap: 2 }}
    >
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={{
            width: tamanho,
            height: tamanho,
            borderRadius: tamanho / 2,
            backgroundColor: i < n ? cor : "transparent",
            borderWidth: i < n ? 0 : 1,
            borderColor: cor,
          }}
        />
      ))}
    </View>
  );
}

export function DificuldadeChip({ nivel, modo = "exibir", selecionado, aoTocar, tamanho = "sm" }: DificuldadeChipProps) {
  const { cores } = useTema();
  if (modo === "pips") return <Pips nivel={nivel} />;
  const { cor, suave } = cores.dificuldade[nivel];
  const pontos = PONTOS_DO_NIVEL[nivel];
  const texto =
    modo === "registrar" ? `+${pontos} ${ROTULO_DO_NIVEL[nivel]}` : `${ROTULO_DO_NIVEL[nivel]} +${pontos}`;
  const grande = tamanho === "md" || modo === "registrar";
  const conteudo = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: espaco[1] + 2,
        backgroundColor: modo === "selecionar" && !selecionado ? "transparent" : suave,
        borderWidth: modo === "selecionar" ? 1.5 : 0,
        borderColor: selecionado ? cor : cores.borda,
        borderRadius: raio.xs,
        paddingHorizontal: modo === "registrar" ? espaco[1] : grande ? espaco[3] : espaco[2],
        paddingVertical: grande ? espaco[2] : 3,
        justifyContent: "center",
      }}
    >
      <Pips nivel={nivel} tamanho={grande ? 7 : 6} />
      <Texto
        variante={modo === "registrar" ? "legenda" : grande ? "corpoForte" : "micro"}
        peso={modo === "registrar" ? 700 : undefined}
        cor={cor}
        numerico
        numberOfLines={1}
      >
        {texto}
      </Texto>
    </View>
  );
  if (!aoTocar) return conteudo;
  return (
    <Pressable
      onPress={aoTocar}
      accessibilityRole="button"
      accessibilityLabel={modo === "registrar" ? `Registrar ${ROTULO_DO_NIVEL[nivel].toLowerCase()}, ${pontos} ${pontos === 1 ? "ponto" : "pontos"}` : texto}
      accessibilityState={{ selected: !!selecionado }}
      style={({ pressed }) => ({
        minHeight: TOQUE_MINIMO,
        justifyContent: "center",
        flex: modo === "registrar" ? 1 : undefined,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {conteudo}
    </Pressable>
  );
}
