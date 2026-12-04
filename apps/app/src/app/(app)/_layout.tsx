import { Stack } from "expo-router";

import { DadosProvider } from "@/estado/DadosProvider";
import { FolhaDescricaoAvulso } from "@/folhas/Folhas";
import { useNotificacoesDaSessao } from "@/notificacoes/ganchos";
import { useTema } from "@/tema/TemaProvider";

/**
 * Tudo o que exige sessão. A raiz só monta este grupo com a sessão aberta, então os dados
 * (e na parte 2, as chamadas à API) só existem depois do Login. Aqui também o aparelho
 * entra na conta para o push e o toque na notificação abre o item.
 */
export default function AppLayout() {
  const { cores } = useTema();
  useNotificacoesDaSessao();
  return (
    <DadosProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: cores.fundo } }}>
        <Stack.Screen name="habito/novo" options={{ presentation: "modal" }} />
        <Stack.Screen name="habito/editar/[id]" options={{ presentation: "modal" }} />
        {/* Só a folha Item, por cima da tela em que o app estava. */}
        <Stack.Screen
          name="item/[id]"
          options={{ presentation: "transparentModal", animation: "fade", contentStyle: { backgroundColor: "transparent" } }}
        />
      </Stack>
      <FolhaDescricaoAvulso />
    </DadosProvider>
  );
}
