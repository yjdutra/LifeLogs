import { Stack } from "expo-router";

import { DadosProvider } from "@/estado/DadosProvider";
import { FolhaDescricaoAvulso } from "@/folhas/Folhas";
import { useTema } from "@/tema/TemaProvider";

/**
 * Tudo o que exige sessão. A raiz só monta este grupo com a sessão aberta, então os dados
 * (e na parte 2, as chamadas à API) só existem depois do Login.
 */
export default function AppLayout() {
  const { cores } = useTema();
  return (
    <DadosProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: cores.fundo } }}>
        <Stack.Screen name="habito/novo" options={{ presentation: "modal" }} />
        <Stack.Screen name="habito/editar/[id]" options={{ presentation: "modal" }} />
      </Stack>
      <FolhaDescricaoAvulso />
    </DadosProvider>
  );
}
