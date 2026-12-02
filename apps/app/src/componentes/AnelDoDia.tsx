import { Check } from "lucide-react-native";
import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { useTema } from "@/tema/TemaProvider";
import type { VarianteTexto } from "@/tema/tokens";
import { Texto } from "@/ui/Texto";

export interface AnelDoDiaProps {
  /** 0 a 1. Alternativa: `pontos` e `meta`. */
  valor?: number;
  pontos?: number;
  meta?: number;
  /** "62%" ou "3/4"; padrão: o percentual. */
  rotulo?: string;
  cor?: string;
  tamanho?: "sm" | "md" | "lg";
  estado?: "normal" | "metaBatida" | "folga";
}

const DIAMETRO = { sm: 28, md: 64, lg: 120 } as const;
const TRACO = { sm: 4, md: 7, lg: 12 } as const;
const TEXTO: Record<"sm" | "md" | "lg", VarianteTexto | null> = {
  sm: null,
  md: "corpoForte",
  lg: "numeroGrande",
};

/** Anel de progresso do dia. Estático (vai para widget). */
export function AnelDoDia({
  valor,
  pontos,
  meta,
  rotulo,
  cor,
  tamanho = "md",
  estado = "normal",
}: AnelDoDiaProps) {
  const { cores } = useTema();
  const v = Math.max(0, Math.min(1, valor ?? (meta ? (pontos ?? 0) / meta : 0)));
  const d = DIAMETRO[tamanho];
  const traco = TRACO[tamanho];
  const r = (d - traco) / 2;
  const circ = 2 * Math.PI * r;
  const batida = estado === "metaBatida";
  const folga = estado === "folga";
  const corArco = batida ? cores.sucesso : (cor ?? cores.acento);
  const texto = rotulo ?? `${Math.round(v * 100)}%`;
  const variante = TEXTO[tamanho];
  return (
    <View
      accessible
      accessibilityLabel={folga ? "Dia de folga" : `Progresso do dia ${texto}`}
      style={{ width: d, height: d, alignItems: "center", justifyContent: "center" }}
    >
      <Svg width={d} height={d} style={{ position: "absolute" }}>
        <Circle
          cx={d / 2}
          cy={d / 2}
          r={r}
          stroke={folga ? cores.apagado : cores.borda}
          strokeWidth={traco}
          strokeDasharray={folga ? [traco, traco] : undefined}
          fill="none"
        />
        {!folga ? (
          <Circle
            cx={d / 2}
            cy={d / 2}
            r={r}
            stroke={corArco}
            strokeWidth={traco}
            strokeLinecap="round"
            strokeDasharray={[circ, circ]}
            strokeDashoffset={circ * (1 - (batida ? 1 : v))}
            fill="none"
            transform={`rotate(-90 ${d / 2} ${d / 2})`}
          />
        ) : null}
      </Svg>
      {batida ? (
        <Check size={d * 0.4} color={cores.sucesso} strokeWidth={3} />
      ) : variante && !folga ? (
        <Texto variante={variante} numerico>
          {texto}
        </Texto>
      ) : null}
    </View>
  );
}
