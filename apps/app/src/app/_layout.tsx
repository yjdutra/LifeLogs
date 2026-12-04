import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { Inter_800ExtraBold } from "@expo-google-fonts/inter/800ExtraBold";
import { QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from "expo-router";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";

import { criarQueryClient } from "@/api/consultas";
import { SessaoProvider, useSessao } from "@/estado/SessaoProvider";
import { usePrepararNotificacoes } from "@/notificacoes/ganchos";
import { TemaProvider, useTema } from "@/tema/TemaProvider";
import { FeedbackProvider } from "@/ui/Feedback";

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RaizLayout() {
  const [carregadas, erro] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  const [consultas] = useState(criarQueryClient);
  usePrepararNotificacoes();

  // Sem a fonte, segue com a do sistema em vez de travar na splash.
  if (!carregadas && !erro) return null;

  return (
    <QueryClientProvider client={consultas}>
      <TemaProvider>
        <Navegacao />
      </TemaProvider>
    </QueryClientProvider>
  );
}

function Navegacao() {
  const { cores, esquema } = useTema();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(cores.fundo).catch(() => undefined);
  }, [cores.fundo]);

  const base = esquema === "escuro" ? DarkTheme : DefaultTheme;
  const tema = {
    ...base,
    colors: {
      ...base.colors,
      primary: cores.acento,
      background: cores.fundo,
      card: cores.superficie,
      text: cores.texto,
      border: cores.borda,
    },
  };

  return (
    <ThemeProvider value={tema}>
      <StatusBar style={esquema === "escuro" ? "light" : "dark"} />
      <View style={{ flex: 1, backgroundColor: esquema === "escuro" ? "#000" : "#E4E4E7" }}>
        {/* No web (só pré-visualização) o app ocupa a largura de um celular. */}
        <View style={Platform.OS === "web" ? larguraDeCelular : { flex: 1 }}>
          <FeedbackProvider>
            <SessaoProvider>
              <Pilha />
            </SessaoProvider>
          </FeedbackProvider>
        </View>
      </View>
    </ThemeProvider>
  );
}

/**
 * Login ou app, pela sessão (§3.1). A splash fica até saber se há sessão: com refresh
 * válido, o app abre direto em Hoje, sem piscar o Login.
 */
function Pilha() {
  const { estado } = useSessao();
  const { cores } = useTema();
  const pronto = estado.fase !== "carregando";

  useEffect(() => {
    if (pronto) SplashScreen.hideAsync().catch(() => undefined);
  }, [pronto]);

  if (!pronto) return null;
  const dentro = estado.fase === "dentro";
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: cores.fundo } }}>
      <Stack.Protected guard={dentro}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!dentro}>
        <Stack.Screen name="entrar" />
      </Stack.Protected>
    </Stack>
  );
}

const larguraDeCelular = { flex: 1, width: "100%", maxWidth: 412, alignSelf: "center" } as const;
