import { WifiOff } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { EstadoVazio } from "@/componentes/EstadoVazio";
import { useConexao } from "@/estado/Conexao";
import { hora } from "@/lib/datas";
import { fusoDoUsuario, instanteNoFuso } from "@/lib/relogio";
import { useTema } from "@/tema/TemaProvider";
import { espaco, raio, TOQUE_MINIMO } from "@/tema/tokens";

import { Texto } from "./Texto";

/**
 * Estados de §3.0 que valem para todas as telas: skeleton da primeira carga, erro sem
 * cache com "Tentar de novo" e a barra de offline (cache do TanStack Query).
 */

/** Um bloco cinza do skeleton (sem animação: respeita "reduzir movimento" de graça). */
export function Bloco({ altura, largura = "100%", redondo }: { altura: number; largura?: number | `${number}%`; redondo?: boolean }) {
  const { cores } = useTema();
  return (
    <View
      style={{
        height: altura,
        width: largura,
        borderRadius: redondo ? altura / 2 : raio.sm,
        backgroundColor: cores.chipFundo,
      }}
    />
  );
}

/** Linhas de skeleton com o formato de uma lista de ItemDoDia. */
export function LinhasCarregando({ quantas = 3 }: { quantas?: number }) {
  return (
    <View style={{ gap: espaco[3] }} accessibilityLabel="Carregando" accessibilityRole="progressbar">
      {Array.from({ length: quantas }, (_, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: espaco[3] }}>
          <Bloco altura={28} largura={28} redondo />
          <View style={{ flex: 1, gap: espaco[1] }}>
            <Bloco altura={14} largura="70%" />
            <Bloco altura={10} largura="40%" />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Primeira carga sem cache: o formato de Hoje (cabeçalho, resumo, faixa de hábitos, lista). */
export function TelaCarregando() {
  const { cores } = useTema();
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: cores.fundo }}>
      <View
        style={{ paddingHorizontal: espaco.margem, paddingTop: espaco[4], gap: espaco.entreCards }}
        accessibilityLabel="Carregando"
        accessibilityRole="progressbar"
      >
        <Bloco altura={28} largura="40%" />
        <Bloco altura={12} largura="30%" />
        <View style={{ height: espaco[2] }} />
        <Bloco altura={128} />
        <View style={{ flexDirection: "row", gap: espaco[3] }}>
          <Bloco altura={96} largura={148} />
          <Bloco altura={96} largura={148} />
        </View>
        <View style={{ height: espaco[2] }} />
        <LinhasCarregando />
      </View>
    </SafeAreaView>
  );
}

/** Erro sem cache: mascote sonolento, "Não deu para carregar." e "Tentar de novo". */
export function EstadoErro({ aoTentar, texto }: { aoTentar: () => void; texto?: string }) {
  return (
    <EstadoVazio
      expressao="sonolenta"
      titulo="Não deu para carregar."
      texto={texto}
      acao={{ texto: "Tentar de novo", aoTocar: aoTentar }}
    />
  );
}

export function TelaErro({ aoTentar, texto }: { aoTentar: () => void; texto?: string }) {
  const { cores } = useTema();
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: cores.fundo, justifyContent: "center" }}>
      <EstadoErro aoTentar={aoTentar} texto={texto} />
    </SafeAreaView>
  );
}

/**
 * Barra sob o cabeçalho quando a última busca não alcançou a API: "Sem conexão · dados de
 * 14:05". O toque tenta de novo. (A fila offline de toques ainda não existe: o que for
 * marcado sem conexão volta atrás com o aviso.)
 */
export function BarraOffline() {
  const conexao = useConexao();
  const { cores } = useTema();
  if (!conexao?.offline) return null;
  const quando = conexao.atualizadoEm ? instanteNoFuso(new Date(conexao.atualizadoEm), fusoDoUsuario()) : null;
  const texto = `Sem conexão${quando ? ` · dados de ${hora(quando.minutos)}` : ""}`;
  return (
    <Pressable
      onPress={conexao.tentarDeNovo}
      accessibilityRole="button"
      accessibilityLabel={`${texto}. Tentar de novo`}
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: espaco[2],
        minHeight: TOQUE_MINIMO,
        marginHorizontal: espaco.margem,
        marginBottom: espaco[2],
        paddingHorizontal: espaco[3],
        borderRadius: raio.sm,
        backgroundColor: cores.chipFundo,
      }}
    >
      <WifiOff size={16} color={cores.textoSecundario} />
      <Texto variante="legenda" cor="textoSecundario" style={{ flex: 1 }}>
        {texto}
      </Texto>
      <Texto variante="legenda" cor="acento" peso={600}>
        Tentar de novo
      </Texto>
    </Pressable>
  );
}
