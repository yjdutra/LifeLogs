import { View } from "react-native";

import type { EstadoDoDia } from "@/dados/tipos";
import { espaco } from "@/tema/tokens";
import { Card } from "@/ui/Card";
import { Texto } from "@/ui/Texto";

import { BolinhasSemana } from "./BolinhasSemana";
import { Chama } from "./Chama";

export interface CardOfensivaProps {
  escopo: "geral" | "habito";
  dias: number;
  mantidaHoje: boolean;
  recorde?: boolean;
  /** Estados de segunda a domingo. */
  semana: readonly EstadoDoDia[];
  metasSemana: number;
  diasAtivosSemana: number;
  aoTocar?: () => void;
}

/**
 * Variante "card" (aba Hábitos). Estático, como pede o widget; as variantes de widget
 * (2x2, 4x1) ficam para a entrega dos widgets.
 */
export function CardOfensiva({
  escopo,
  dias,
  mantidaHoje,
  recorde,
  semana,
  metasSemana,
  diasAtivosSemana,
  aoTocar,
}: CardOfensivaProps) {
  return (
    <Card aoTocar={aoTocar} rotulo={`Ofensiva ${escopo === "geral" ? "geral" : "do hábito"}: ${dias} dias`}>
      <View style={{ gap: espaco[4] }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[4] }}>
          <Chama estado={!mantidaHoje ? "apagada" : recorde ? "recorde" : "acesa"} tamanho={56} />
          <View style={{ flex: 1 }}>
            <Texto variante="numeroGrande" cor={mantidaHoje ? "fogo" : "textoSecundario"} numerico>
              {dias}
            </Texto>
            <Texto variante="corpoForte" cor="textoSecundario">
              {dias === 1 ? "dia de ofensiva" : "dias de ofensiva"}
            </Texto>
          </View>
        </View>
        <BolinhasSemana dias={semana} tamanho={32} />
        <Texto variante="legenda" cor="textoSecundario" numerico>
          {metasSemana} de {diasAtivosSemana} dias com meta nesta semana
        </Texto>
      </View>
    </Card>
  );
}
