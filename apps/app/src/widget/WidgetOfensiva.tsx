"use no memo"; // a biblioteca chama os componentes como funções (sem React Compiler)

import { FlexWidget, type HexColor, OverlapWidget, SvgWidget, TextWidget } from "react-native-android-widget";

import { LINK_DE_HOJE, type LayoutDoWidget, ZONA_DE_TEXTO } from "./layout";

/**
 * O widget "Ofensiva" (2×1). Só desenha o `LayoutDoWidget` (layout.ts): a arte é uma SVG
 * renderizada como imagem pelo SvgWidget e, por cima, a chama, o número e a frase nativos.
 * O widget inteiro é um toque só, que abre `lifelogs://hoje`.
 *
 * Este arquivo importa a biblioteca nativa: só é carregado (com `require`) depois de
 * `widgetDisponivel()`; nunca no Expo Go, no web ou no Jest. Sem Fragment: a biblioteca não o
 * entende (cada filho precisa ser um componente dela).
 */
export function WidgetOfensiva({ layout }: { layout: LayoutDoWidget }) {
  const { largura, altura, texto } = layout;
  return (
    <OverlapWidget
      style={{ width: "match_parent", height: "match_parent" }}
      clickAction="OPEN_URI"
      clickActionData={{ uri: LINK_DE_HOJE }}
      accessibilityLabel={layout.descricao}
    >
      <SvgWidget svg={layout.arteSvg} style={{ width: largura, height: altura }} />
      <FlexWidget
        style={{
          width: ZONA_DE_TEXTO.esquerda + ZONA_DE_TEXTO.largura,
          height: "match_parent",
          flexDirection: "column",
          justifyContent: "center",
          paddingLeft: ZONA_DE_TEXTO.esquerda,
          paddingVertical: altura < 96 ? 6 : ZONA_DE_TEXTO.margemVertical,
        }}
      >
        {texto.tipo === "neutra" ? (
          <TextWidget
            text={texto.frase}
            maxLines={2}
            truncate="END"
            style={{
              width: ZONA_DE_TEXTO.largura,
              fontSize: 17,
              fontWeight: "700",
              lineHeight: 21,
              color: texto.cor as HexColor,
            }}
          />
        ) : (
          <FlexWidget style={{ flexDirection: "column" }}>
            <FlexWidget style={{ flexDirection: "row", alignItems: "center" }}>
              <SvgWidget svg={texto.chamaSvg} style={{ width: 26, height: 26 }} />
              <TextWidget
                text={texto.numero}
                maxLines={1}
                allowFontScaling={false}
                style={{
                  marginLeft: 4,
                  fontSize: texto.tamanhoNumero,
                  fontWeight: "700",
                  color: texto.corNumero as HexColor,
                }}
              />
            </FlexWidget>
            <TextWidget
              text={texto.frase}
              maxLines={texto.linhasFrase}
              truncate="END"
              style={{
                width: ZONA_DE_TEXTO.largura,
                marginTop: 2,
                marginLeft: 1,
                fontSize: 13,
                fontWeight: "500",
                lineHeight: 17,
                color: texto.corFrase as HexColor,
              }}
            />
          </FlexWidget>
        )}
      </FlexWidget>
    </OverlapWidget>
  );
}
