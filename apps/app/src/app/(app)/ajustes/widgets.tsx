import { Image, Platform, View } from "react-native";

import { espaco, raio } from "@/tema/tokens";
import { Card } from "@/ui/Card";
import { Secao, Tela } from "@/ui/Tela";
import { Texto } from "@/ui/Texto";

/** A mesma imagem do seletor de widgets do Android (gerada por scripts/gerar-artes.mjs). */
const PREVIA = require("../../../../assets/widget/previa-ofensiva.png");

const PASSOS = [
  "Toque e segure um espaço vazio da tela inicial.",
  "Toque em Widgets.",
  "Procure LifeLogs e arraste Ofensiva (2×1) para a tela.",
];

/**
 * Ajustes › Widgets (widget-e-icone.md §2.12): a prévia do widget de ofensiva e o passo a
 * passo para colocá-lo na tela inicial. O widget segue as cores da própria arte, não o tema.
 */
export default function AjustesWidgets() {
  const android = Platform.OS === "android";
  return (
    <Tela voltar titulo="Widgets">
      <Card>
        <Image
          source={PREVIA}
          resizeMode="contain"
          accessibilityLabel="Prévia do widget Ofensiva: 12 dias, ofensiva garantida"
          style={{ width: "100%", aspectRatio: 250 / 110, borderRadius: raio.widget }}
        />
        <Texto variante="corpoForte" style={{ marginTop: espaco[3] }}>
          Ofensiva
        </Texto>
        <Texto cor="textoSecundario" style={{ marginTop: espaco[1] }}>
          Mostra a sua ofensiva geral com uma arte que muda ao longo do dia. Tocar nele abre o Hoje.
        </Texto>
      </Card>

      <Secao titulo="Como adicionar à tela inicial" />
      <Card>
        {android ? (
          PASSOS.map((passo, i) => (
            <View key={passo} style={{ flexDirection: "row", gap: espaco[3], paddingVertical: espaco[1] }}>
              <Texto variante="corpoForte" cor="textoSecundario">
                {i + 1}.
              </Texto>
              <Texto style={{ flex: 1 }}>{passo}</Texto>
            </View>
          ))
        ) : (
          <Texto cor="textoSecundario">O widget está disponível no Android. No iPhone, chega numa próxima versão.</Texto>
        )}
      </Card>
    </Tela>
  );
}
