import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";

import type { ExpressaoMascote, FormaMascote } from "@/dados/tipos";
import { type CorHabito, coresHabito } from "@/tema/tokens";

/**
 * Blobs no estilo do OpenBot (decisão 2026-12-02): 6 formas × 8 cores × 3 expressões,
 * corpo liso e dois olhos ovais. Desenho estático. Mascote do app = blob roxo (também na
 * arte neutra do widget; as artes do widget são SVGs próprias em src/widget/artes).
 */

export interface MascoteProps {
  forma: FormaMascote;
  cor: CorHabito;
  expressao?: ExpressaoMascote;
  /** 16 a 96 dp. */
  tamanho?: number;
  rotulo?: string;
}

export const FORMAS_MASCOTE: readonly FormaMascote[] = [
  "polvo",
  "flor",
  "fantasma",
  "gota",
  "triangulo",
  "quadrado",
];

const CORPOS: Record<Exclude<FormaMascote, "flor" | "quadrado">, string> = {
  polvo:
    "M12 56 C12 30 29 12 50 12 C71 12 88 30 88 56 L88 70 C88 80 84 90 78 90 C73 90 72 84 70 78 C68 88 64 94 58 94 C53 94 52 86 50 80 C48 86 47 94 42 94 C36 94 32 88 30 78 C28 84 27 90 22 90 C16 90 12 80 12 70 Z",
  fantasma:
    "M18 50 C18 26 32 10 50 10 C68 10 82 26 82 50 L82 86 C82 93 76 95 72 90 L66 83 L58 91 C54 95 46 95 42 91 L34 83 L28 90 C24 95 18 93 18 86 Z",
  gota: "M50 6 C64 26 84 44 84 64 C84 84 69 95 50 95 C31 95 16 84 16 64 C16 44 36 26 50 6 Z",
  triangulo:
    "M50 10 C56 10 60 14 64 21 L91 72 C97 84 91 93 78 93 L22 93 C9 93 3 84 9 72 L36 21 C40 14 44 10 50 10 Z",
};

/** Altura dos olhos por forma (o triângulo tem o "rosto" mais baixo). */
const OLHO_Y: Record<FormaMascote, number> = {
  polvo: 46,
  flor: 50,
  fantasma: 46,
  gota: 60,
  triangulo: 64,
  quadrado: 50,
};

function Corpo({ forma, cor }: { forma: FormaMascote; cor: string }) {
  if (forma === "quadrado") return <Rect x={12} y={14} width={76} height={74} rx={22} fill={cor} />;
  if (forma === "flor") {
    const petalas = Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      return <Circle key={i} cx={50 + Math.cos(a) * 26} cy={52 + Math.sin(a) * 26} r={18} fill={cor} />;
    });
    return (
      <G>
        {petalas}
        <Circle cx={50} cy={52} r={30} fill={cor} />
      </G>
    );
  }
  return <Path d={CORPOS[forma]} fill={cor} />;
}

const ESCURO = "#1B1B22";

function Olhos({ expressao, y }: { expressao: ExpressaoMascote; y: number }) {
  const xs = [39, 61];
  if (expressao === "feliz") {
    return (
      <G>
        {xs.map((x) => (
          <Path
            key={x}
            d={`M${x - 6} ${y + 2} Q${x} ${y - 8} ${x + 6} ${y + 2}`}
            stroke={ESCURO}
            strokeWidth={4}
            strokeLinecap="round"
            fill="none"
          />
        ))}
      </G>
    );
  }
  if (expressao === "sonolenta") {
    return (
      <G>
        {xs.map((x) => (
          <G key={x}>
            <Path d={`M${x - 7} ${y} A7 6 0 0 0 ${x + 7} ${y} Z`} fill="#FFFFFF" />
            <Ellipse cx={x} cy={y + 3} rx={3} ry={2.5} fill={ESCURO} />
            <Path
              d={`M${x - 8} ${y} L${x + 8} ${y}`}
              stroke={ESCURO}
              strokeWidth={2.5}
              strokeLinecap="round"
            />
          </G>
        ))}
      </G>
    );
  }
  return (
    <G>
      {xs.map((x) => (
        <G key={x}>
          <Ellipse cx={x} cy={y} rx={7} ry={9.5} fill="#FFFFFF" />
          <Ellipse cx={x} cy={y + 3} rx={3.6} ry={4.8} fill={ESCURO} />
        </G>
      ))}
    </G>
  );
}

export function Mascote({ forma, cor, expressao = "neutra", tamanho = 40, rotulo }: MascoteProps) {
  const t = Math.min(96, Math.max(16, tamanho));
  return (
    <Svg
      width={t}
      height={t}
      viewBox="0 0 100 100"
      {...(rotulo ? { accessible: true, accessibilityLabel: rotulo } : null)}
    >
      <Corpo forma={forma} cor={coresHabito[cor]} />
      {/* brilho suave no alto, como nos blobs do OpenBot */}
      <Ellipse cx={36} cy={28} rx={12} ry={7} fill="#FFFFFF" opacity={0.18} />
      <Olhos expressao={expressao} y={OLHO_Y[forma]} />
    </Svg>
  );
}

/** O mascote do app: blob roxo. */
export function MascoteApp({ expressao = "neutra", tamanho = 64 }: { expressao?: ExpressaoMascote; tamanho?: number }) {
  return <Mascote forma="polvo" cor="roxo" expressao={expressao} tamanho={tamanho} rotulo="LifeLogs" />;
}
