import { useId } from "react";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";

import { useTema } from "@/tema/TemaProvider";

export type EstadoChama = "acesa" | "apagada" | "recorde";

export interface ChamaProps {
  estado: EstadoChama;
  /** 16 a 96 dp (altura). */
  tamanho?: number;
}

const CORPO =
  "M50 6 C60 22 86 38 86 70 C86 96 69 114 50 114 C31 114 14 96 14 70 C14 52 24 40 32 32 C33 44 38 51 45 54 C40 36 42 20 50 6 Z";
const GOTA =
  "M50 62 C56 72 66 80 66 92 C66 102 59 108 50 108 C41 108 34 102 34 92 C34 80 44 72 50 62 Z";

/**
 * Chama própria (§7.4): gradiente de fogo com gota interna clara, como no Duolingo.
 * Apagada = cinza. Recorde = anel de brilho estático. Sem animação (vai para widget).
 */
export function Chama({ estado, tamanho = 24 }: ChamaProps) {
  const { cores } = useTema();
  const id = useId().replace(/:/g, "");
  const t = Math.min(96, Math.max(16, tamanho));
  const apagada = estado === "apagada";
  const [c1, c2] = apagada ? [cores.apagado, cores.textoSecundario] : cores.fogoGradiente;
  return (
    <Svg
      width={(t * 100) / 120}
      height={t}
      viewBox="0 0 100 120"
      accessibilityLabel={apagada ? "Chama apagada" : "Chama acesa"}
    >
      <Defs>
        <LinearGradient id={`fogo${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c1} />
          <Stop offset="1" stopColor={c2} />
        </LinearGradient>
      </Defs>
      {estado === "recorde" ? (
        <Circle cx={50} cy={74} r={46} fill={cores.fogoGradiente[0]} opacity={0.22} />
      ) : null}
      <Path d={CORPO} fill={`url(#fogo${id})`} />
      <Path d={GOTA} fill="#FFFFFF" opacity={apagada ? 0.35 : 0.85} />
    </Svg>
  );
}
