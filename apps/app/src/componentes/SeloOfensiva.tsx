import { View } from "react-native";

import { useTema } from "@/tema/TemaProvider";
import { espaco, raio } from "@/tema/tokens";
import { Texto } from "@/ui/Texto";

import { Chama } from "./Chama";

export interface SeloOfensivaProps {
  dias: number;
  /** Cor fogo se sim, cinza se não. */
  mantidaHoje: boolean;
  /** "12 dias" em vez de só "12". */
  mostrarTexto?: boolean;
  variante?: "chip" | "minimo";
  tamanho?: "sm" | "md";
}

/** Chip "3 dias" com fundo fogoSuave (como "3 day streak") ou mínimo (chama + número). */
export function SeloOfensiva({
  dias,
  mantidaHoje,
  mostrarTexto,
  variante = "chip",
  tamanho = "sm",
}: SeloOfensivaProps) {
  const { cores } = useTema();
  const cor = mantidaHoje ? cores.fogo : cores.textoTerciario;
  const texto = mostrarTexto ? `${dias} ${dias === 1 ? "dia" : "dias"}` : String(dias);
  const chama = tamanho === "md" ? 18 : 14;
  return (
    <View
      accessible
      accessibilityLabel={`Ofensiva de ${dias} ${dias === 1 ? "dia" : "dias"}${mantidaHoje ? ", mantida hoje" : ", ainda não mantida hoje"}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        ...(variante === "chip"
          ? {
              backgroundColor: mantidaHoje ? cores.fogoSuave : cores.chipFundo,
              borderRadius: raio.pill,
              paddingHorizontal: espaco[2],
              paddingVertical: 3,
            }
          : null),
      }}
    >
      <Chama estado={mantidaHoje ? "acesa" : "apagada"} tamanho={chama} />
      <Texto variante={tamanho === "md" ? "corpoForte" : "legenda"} peso={700} cor={cor} numerico>
        {texto}
      </Texto>
    </View>
  );
}
