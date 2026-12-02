import type { ReactNode } from "react";
import { View } from "react-native";

import { useTema } from "@/tema/TemaProvider";
import { espaco } from "@/tema/tokens";
import { Card } from "@/ui/Card";
import { Texto } from "@/ui/Texto";

export interface CardIncentivoProps {
  /** Ícone ou mascote à esquerda. */
  icone: ReactNode;
  /** Texto com um trecho em destaque: ["Conclua ", "1 item", " hoje..."]. */
  texto: readonly [string, string, string];
  tom?: "fogo" | "acento" | "sucesso";
}

/** "Mantenha sua **ofensiva perfeita**...", como o card do Duolingo. */
export function CardIncentivo({ icone, texto, tom = "fogo" }: CardIncentivoProps) {
  const { cores } = useTema();
  const [antes, destaque, depois] = texto;
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[4] }}>
        {icone}
        <Texto style={{ flex: 1 }} cor="textoSecundario">
          {antes}
          <Texto peso={700} cor={cores[tom]}>
            {destaque}
          </Texto>
          {depois}
        </Texto>
      </View>
    </Card>
  );
}
