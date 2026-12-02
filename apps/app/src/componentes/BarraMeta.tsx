import { Flame, Trophy } from "lucide-react-native";
import { View } from "react-native";

import { calcularBarraMeta } from "@/logica/barraMeta";
import { useTema } from "@/tema/TemaProvider";
import { type CorHabito, coresHabito, espaco } from "@/tema/tokens";
import { Texto } from "@/ui/Texto";

export interface BarraMetaProps {
  pontos: number;
  /** Meta do hábito (padrão 4): um segmento por ponto. */
  meta?: number;
  cor: CorHabito;
  /** Chama sobre o 1º segmento e troféu no fim (só na completa). */
  marcos?: boolean;
  tamanho?: "compacta" | "completa";
  /**
   * Níveis do domínio (`ofensiva.mantidaHoje` e `bateuMeta`). Quando vêm, valem sobre a
   * conta dos pontos: a barra só fica verde quando o domínio diz que a meta foi batida.
   */
  mantida?: boolean;
  metaBatida?: boolean;
}

/**
 * Barra segmentada da meta do dia. Na meta batida fica toda verde-sucesso.
 * Estática (sem animação), pronta para widget.
 */
export function BarraMeta({
  pontos,
  meta = 4,
  cor,
  marcos = true,
  tamanho = "completa",
  mantida,
  metaBatida,
}: BarraMetaProps) {
  const { cores } = useTema();
  const b = calcularBarraMeta(pontos, meta);
  const batida = metaBatida ?? b.metaBatida;
  const manteve = mantida ?? pontos > 0;
  const completa = tamanho === "completa";
  const altura = completa ? 10 : 6;
  const corCheia = batida ? cores.sucesso : coresHabito[cor];
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Meta do dia: ${b.rotulo}`}
      accessibilityValue={{ min: 0, max: b.segmentos.length, now: Math.min(pontos, b.segmentos.length) }}
      style={{ gap: espaco[1] }}
    >
      {completa && marcos ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Flame size={14} color={manteve ? cores.fogo : cores.textoTerciario} strokeWidth={2.2} />
          <Trophy size={14} color={batida ? cores.sucesso : cores.textoTerciario} strokeWidth={2.2} />
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: completa ? 4 : 3 }}>
        {b.segmentos.map((cheio, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: altura,
              borderRadius: altura / 2,
              backgroundColor: cheio ? corCheia : cores.borda,
            }}
          />
        ))}
      </View>
      {completa ? (
        <Texto variante="legenda" cor={batida ? "sucesso" : "textoSecundario"} numerico>
          {b.rotulo}
        </Texto>
      ) : null}
    </View>
  );
}
