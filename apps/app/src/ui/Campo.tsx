import { Eye, EyeOff } from "lucide-react-native";
import { forwardRef, useState } from "react";
import { TextInput, type TextInputInstance, type TextInputProps, View } from "react-native";

import { useTema } from "@/tema/TemaProvider";
import { espaco, raio, TOQUE_MINIMO } from "@/tema/tokens";

import { BotaoIcone } from "./Botao";
import { Texto } from "./Texto";

export interface CampoProps extends Omit<TextInputProps, "style"> {
  rotulo: string;
  /** Texto de erro inline, sob o campo (cor de perigo). */
  erro?: string | null;
  /** Texto de apoio sob o campo, quando não há erro. */
  dica?: string;
  /** Campo de senha com o botão mostrar/ocultar. */
  senha?: boolean;
}

/** Campo de texto com rótulo visível, erro inline e área de toque de 48 dp. */
export const Campo = forwardRef<TextInputInstance, CampoProps>(function Campo(
  { rotulo, erro, dica, senha, ...resto },
  ref,
) {
  const { cores } = useTema();
  const [mostrar, setMostrar] = useState(false);
  return (
    <View style={{ gap: espaco[1] }}>
      <Texto variante="legenda" cor="textoSecundario">
        {rotulo}
      </Texto>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          minHeight: TOQUE_MINIMO,
          borderRadius: raio.sm,
          borderWidth: 1,
          borderColor: erro ? cores.perigo : cores.borda,
          paddingLeft: espaco[3],
          paddingRight: senha ? 0 : espaco[3],
          backgroundColor: cores.superficie,
        }}
      >
        <TextInput
          ref={ref}
          accessibilityLabel={rotulo}
          placeholderTextColor={cores.textoTerciario}
          secureTextEntry={senha && !mostrar}
          autoCapitalize={senha ? "none" : resto.autoCapitalize}
          autoCorrect={senha ? false : resto.autoCorrect}
          {...resto}
          style={{ flex: 1, minHeight: TOQUE_MINIMO, color: cores.texto, fontSize: 15 }}
        />
        {senha ? (
          <BotaoIcone
            icone={mostrar ? EyeOff : Eye}
            rotulo={mostrar ? "Ocultar senha" : "Mostrar senha"}
            cor={cores.textoSecundario}
            tamanho={20}
            aoTocar={() => setMostrar((m) => !m)}
          />
        ) : null}
      </View>
      {erro ? (
        <Texto variante="legenda" cor="perigo" accessibilityLiveRegion="polite">
          {erro}
        </Texto>
      ) : dica ? (
        <Texto variante="legenda" cor="textoTerciario">
          {dica}
        </Texto>
      ) : null}
    </View>
  );
});
