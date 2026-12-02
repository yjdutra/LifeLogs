import { Tabs } from "expo-router/js-tabs";
import { Calendar, Columns3, Flame, type LucideIcon, Sun } from "lucide-react-native";
import type { ColorValue } from "react-native";

import { useTema } from "@/tema/TemaProvider";
import { fontes } from "@/tema/tokens";

/** As 4 abas, com rótulo sempre visível (§2). Ajustes não é aba. */
export default function AbasLayout() {
  const { cores } = useTema();
  const icone = (Icone: LucideIcon) =>
    function IconeDaAba({ color }: { color: ColorValue }) {
      return <Icone size={24} color={color} strokeWidth={2} />;
    };
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: cores.acento,
        tabBarInactiveTintColor: cores.textoSecundario,
        tabBarLabelStyle: { fontFamily: fontes[600], fontSize: 11 },
        tabBarStyle: {
          backgroundColor: cores.superficie,
          borderTopColor: cores.borda,
        },
        sceneStyle: { backgroundColor: cores.fundo },
      }}
    >
      <Tabs.Screen name="hoje" options={{ title: "Hoje", tabBarIcon: icone(Sun) }} />
      <Tabs.Screen name="agenda" options={{ title: "Agenda", tabBarIcon: icone(Calendar) }} />
      <Tabs.Screen name="habitos" options={{ title: "Hábitos", tabBarIcon: icone(Flame) }} />
      <Tabs.Screen name="projetos" options={{ title: "Projetos", tabBarIcon: icone(Columns3) }} />
    </Tabs>
  );
}
