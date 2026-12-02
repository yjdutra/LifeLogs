import { View } from "react-native";

import type { MascoteInfo } from "@/dados/tipos";
import type { Motivacao } from "@/logica/motivacional";
import { espaco } from "@/tema/tokens";
import { Texto } from "@/ui/Texto";

import { Mascote } from "./Mascote";

export interface EstadoMotivacionalProps {
  /** Saída de `motivacaoDoHabito` ou `motivacaoGeral`. */
  motivacao: Motivacao;
  /** Mascote do hábito; no geral, o mascote do app. */
  mascote?: MascoteInfo;
  variante?: "completo" | "soTitulo";
}

export function EstadoMotivacional({
  motivacao,
  mascote = { forma: "polvo", cor: "roxo" },
  variante = "completo",
}: EstadoMotivacionalProps) {
  if (variante === "soTitulo") {
    return <Texto variante="corpoForte">{motivacao.titulo}</Texto>;
  }
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[3], flexShrink: 1 }}>
      <Mascote forma={mascote.forma} cor={mascote.cor} expressao={motivacao.expressao} tamanho={44} />
      <View style={{ flexShrink: 1 }}>
        <Texto variante="secao">{motivacao.titulo}</Texto>
        <Texto variante="legenda" cor="textoSecundario">
          {motivacao.subtitulo}
        </Texto>
      </View>
    </View>
  );
}
