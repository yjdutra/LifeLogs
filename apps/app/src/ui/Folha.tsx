import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTema } from "@/tema/TemaProvider";
import { espaco, raio } from "@/tema/tokens";

import { Texto } from "./Texto";

export interface FolhaProps {
  visivel: boolean;
  aoFechar: () => void;
  titulo?: string;
  children: ReactNode;
  /** Fixo embaixo, fora da rolagem e acima do teclado (botão "Criar"/"Salvar"). */
  rodape?: ReactNode;
  /** Ocupa até a altura toda (formulário); padrão: até 85%. */
  alta?: boolean;
  /** Ação no canto do título (ex.: voltar numa subfolha). */
  esquerda?: ReactNode;
}

/**
 * Folha inferior (bottom sheet) mínima: Modal transparente que sobe de baixo, alça,
 * topo com raio lg e fundo escurecido que fecha ao tocar. Sem arrastar nem encaixes
 * 60%/100% (o formulário usa `alta`, que cresce com o conteúdo até a tela toda); o
 * `rodape` fica fixo acima do teclado.
 */
export function Folha({ visivel, aoFechar, titulo, children, rodape, alta, esquerda }: FolhaProps) {
  const { cores, sombras } = useTema();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visivel}
      transparent
      animationType="slide"
      onRequestClose={aoFechar}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior="padding"
        style={{ flex: 1, justifyContent: "flex-end", paddingTop: alta ? insets.top + espaco[2] : 0 }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fechar"
          onPress={aoFechar}
          style={{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.5)" }}
        />
        <View
          style={{
            backgroundColor: cores.superficieElevada,
            borderTopLeftRadius: raio.lg,
            borderTopRightRadius: raio.lg,
            paddingBottom: insets.bottom + espaco[4],
            maxHeight: alta ? "100%" : "85%",
            // na prévia web, a folha acompanha a largura de celular do app
            ...(Platform.OS === "web" ? { width: "100%", maxWidth: 412, alignSelf: "center" } : null),
            ...sombras.folha,
          }}
        >
          <View style={{ alignItems: "center", paddingVertical: espaco[2] }}>
            <View
              style={{ width: 36, height: 4, borderRadius: raio.pill, backgroundColor: cores.borda }}
            />
          </View>
          {titulo || esquerda ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: esquerda ? espaco[1] : espaco.margem,
                marginBottom: espaco[2],
                gap: espaco[1],
              }}
            >
              {esquerda}
              {titulo ? (
                <Texto variante="secao" accessibilityRole="header" style={{ flex: 1 }}>
                  {titulo}
                </Texto>
              ) : null}
            </View>
          ) : null}
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: espaco.margem, gap: espaco[3], paddingBottom: rodape ? espaco[3] : 0 }}
          >
            {children}
          </ScrollView>
          {rodape ? <View style={{ paddingHorizontal: espaco.margem, paddingTop: espaco[2] }}>{rodape}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
