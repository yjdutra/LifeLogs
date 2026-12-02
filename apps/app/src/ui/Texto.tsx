import { Text, type TextProps, type TextStyle } from "react-native";

import { useTema } from "@/tema/TemaProvider";
import { fontes, tipografia, type VarianteTexto } from "@/tema/tokens";

type CorTexto = "texto" | "textoSecundario" | "textoTerciario" | "acento" | "fogo" | "sucesso" | "perigo";

export interface TextoProps extends TextProps {
  variante?: VarianteTexto;
  cor?: CorTexto | (string & {});
  peso?: keyof typeof fontes;
  /** Números com largura fixa (§7.2). */
  numerico?: boolean;
  caixaAlta?: boolean;
  alinhar?: TextStyle["textAlign"];
}

export function Texto({
  variante = "corpo",
  cor = "texto",
  peso,
  numerico,
  caixaAlta,
  alinhar,
  style,
  ...resto
}: TextoProps) {
  const { cores } = useTema();
  const corFinal = (cores as unknown as Record<string, unknown>)[cor];
  return (
    <Text
      maxFontSizeMultiplier={1.3}
      {...resto}
      style={[
        tipografia[variante],
        { color: typeof corFinal === "string" ? corFinal : cor },
        peso ? { fontFamily: fontes[peso] } : null,
        numerico ? { fontVariant: ["tabular-nums"] } : null,
        caixaAlta ? { textTransform: "uppercase", letterSpacing: 0.6 } : null,
        alinhar ? { textAlign: alinhar } : null,
        style,
      ]}
    />
  );
}
