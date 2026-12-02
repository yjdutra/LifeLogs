import type { ReactNode } from "react";
import { Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTema } from "@/tema/TemaProvider";
import { espaco, raio } from "@/tema/tokens";

import { Texto } from "./Texto";

export interface FolhaProps {
  visivel: boolean;
  aoFechar: () => void;
  titulo?: string;
  children: ReactNode;
}

/**
 * Folha inferior (bottom sheet) mínima: Modal transparente que sobe de baixo, alça,
 * topo com raio lg e fundo escurecido que fecha ao tocar. Sem arrastar nem encaixes
 * 60%/100% nesta entrega (ver README do app, "Pendências").
 */
export function Folha({ visivel, aoFechar, titulo, children }: FolhaProps) {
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
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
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
            maxHeight: "85%",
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
          {titulo ? (
            <Texto variante="secao" style={{ paddingHorizontal: espaco.margem, marginBottom: espaco[2] }}>
              {titulo}
            </Texto>
          ) : null}
          <ScrollView contentContainerStyle={{ paddingHorizontal: espaco.margem, gap: espaco[3] }}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
