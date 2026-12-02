import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { Inter_800ExtraBold } from "@expo-google-fonts/inter/800ExtraBold";
import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from "expo-router";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect } from "react";
import { Platform, View } from "react-native";

import { DadosProvider } from "@/estado/DadosProvider";
import { FolhaDescricaoAvulso } from "@/folhas/Folhas";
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

  useEffect(() => {
    if (carregadas || erro) SplashScreen.hideAsync().catch(() => undefined);
  }, [carregadas, erro]);

  // Sem a fonte, segue com a do sistema em vez de travar na splash.
  if (!carregadas && !erro) return null;

  return (
    <TemaProvider>
      <Navegacao />
    </TemaProvider>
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
            <DadosProvider>
              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: cores.fundo } }} />
              <FolhaDescricaoAvulso />
            </DadosProvider>
          </FeedbackProvider>
        </View>
      </View>
    </ThemeProvider>
  );
}

const larguraDeCelular = { flex: 1, width: "100%", maxWidth: 412, alignSelf: "center" } as const;
