import { router } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useTema } from "@/tema/TemaProvider";
import { espaco } from "@/tema/tokens";

import { BotaoIcone } from "./Botao";
import { BarraOffline } from "./Estados";
import { Texto } from "./Texto";

export interface TelaProps {
  titulo?: string;
  legenda?: string;
  /** Elemento no lugar do título (ex.: mascote + nome do hábito). */
  tituloCustom?: ReactNode;
  direita?: ReactNode;
  voltar?: boolean;
  /** Fica por cima da rolagem (FAB). */
  sobreposto?: ReactNode;
  rolar?: boolean;
  children: ReactNode;
}

function voltarOuHoje() {
  if (router.canGoBack()) router.back();
  else router.replace("/hoje");
}

/** Esqueleto de tela: cabeçalho, rolagem com margem lateral 16 e espaço entre cards 12. */
export function Tela({ titulo, legenda, tituloCustom, direita, voltar, sobreposto, rolar = true, children }: TelaProps) {
  const { cores } = useTema();
  const cabecalho = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: voltar ? espaco[1] : espaco.margem,
        paddingTop: espaco[2],
        paddingBottom: espaco[2],
        gap: espaco[1],
        minHeight: 56,
      }}
    >
      {voltar ? <BotaoIcone icone={ArrowLeft} rotulo="Voltar" aoTocar={voltarOuHoje} /> : null}
      <View style={{ flex: 1 }}>
        {tituloCustom ?? (
          <>
            {titulo ? (
              <Texto variante={voltar ? "secao" : "titulo"} accessibilityRole="header">
                {titulo}
              </Texto>
            ) : null}
            {legenda ? (
              <Texto variante="legenda" cor="textoSecundario">
                {legenda}
              </Texto>
            ) : null}
          </>
        )}
      </View>
      {direita ? <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[1] }}>{direita}</View> : null}
    </View>
  );
  const corpo = rolar ? (
    <ScrollView
      contentContainerStyle={{ paddingHorizontal: espaco.margem, paddingBottom: 120, gap: espaco.entreCards }}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={{ flex: 1, paddingHorizontal: espaco.margem, gap: espaco.entreCards }}>{children}</View>
  );
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: cores.fundo }}>
      {cabecalho}
      <BarraOffline />
      {corpo}
      {sobreposto}
    </SafeAreaView>
  );
}

/** Título de seção dentro da tela. */
export function Secao({ titulo, direita }: { titulo: string; direita?: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginTop: espaco[3],
      }}
    >
      <Texto variante="secao" accessibilityRole="header">
        {titulo}
      </Texto>
      {direita}
    </View>
  );
}
