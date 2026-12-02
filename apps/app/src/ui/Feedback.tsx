import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Animated, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Mascote } from "@/componentes/Mascote";
import type { MascoteInfo } from "@/dados/tipos";
import { useTema } from "@/tema/TemaProvider";
import { coresClaro, coresEscuro, espaco, raio, TOQUE_MINIMO } from "@/tema/tokens";

import { useReduzirMovimento } from "./movimento";
import { Texto } from "./Texto";

/**
 * Feedback não bloqueante (§3.0 e §8): Snackbar com "Desfazer" (5 s), Toast curto e
 * CelebracaoMeta (card inferior, 2,5 s ou até o toque). Ficam acima da barra de abas e
 * do FAB. Celebrações chegam em fila: duas metas no mesmo toque aparecem uma depois da outra.
 */

interface AcaoSnackbar {
  texto: string;
  aoTocar: () => void;
}

interface Snackbar {
  id: number;
  texto: string;
  /** A ação principal (ex.: "Desfazer"), sempre por último. */
  acao?: AcaoSnackbar;
  /** Uma ação a mais antes dela (ex.: "Adicionar descrição"). */
  extra?: AcaoSnackbar;
}

interface Celebracao {
  id: number;
  titulo: string;
  texto: string;
  mascote: MascoteInfo;
}

interface ValorFeedback {
  snackbar: (texto: string, acao?: AcaoSnackbar, extra?: AcaoSnackbar) => void;
  toast: (texto: string) => void;
  celebrar: (c: Omit<Celebracao, "id">) => void;
}

const ContextoFeedback = createContext<ValorFeedback | null>(null);

/**
 * Distância do fundo da tela: barra de abas (~56) + margem do FAB (16) + FAB (56) + folga.
 * Assim o feedback não cobre os rótulos das abas nem o FAB.
 */
const ACIMA_DAS_ABAS_E_FAB = 56 + 16 + 56 + espaco[2];

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [snack, setSnack] = useState<Snackbar | null>(null);
  const [toast, setToast] = useState<{ id: number; texto: string } | null>(null);
  const [celebracoes, setCelebracoes] = useState<Celebracao[]>([]);
  const celebracao = celebracoes[0] ?? null;
  const seq = useRef(0);

  const valor = useMemo<ValorFeedback>(
    () => ({
      snackbar: (texto, acao, extra) => setSnack({ id: ++seq.current, texto, acao, extra }),
      toast: (texto) => setToast({ id: ++seq.current, texto }),
      celebrar: (c) => setCelebracoes((fila) => [...fila, { ...c, id: ++seq.current }]),
    }),
    [],
  );

  const proximaCelebracao = () => setCelebracoes((fila) => fila.slice(1));

  useAutoFechar(snack?.id, 5000, () => setSnack(null));
  useAutoFechar(toast?.id, 2500, () => setToast(null));
  useAutoFechar(celebracao?.id, 2500, proximaCelebracao);

  return (
    <ContextoFeedback.Provider value={valor}>
      {children}
      <Camada
        snack={snack}
        toast={toast}
        celebracao={celebracao}
        fecharSnack={() => setSnack(null)}
        fecharCelebracao={proximaCelebracao}
      />
    </ContextoFeedback.Provider>
  );
}

function useAutoFechar(id: number | undefined, ms: number, fechar: () => void) {
  const ref = useRef(fechar);
  ref.current = fechar;
  useEffect(() => {
    if (id === undefined) return;
    const t = setTimeout(() => ref.current(), ms);
    return () => clearTimeout(t);
  }, [id, ms]);
}

function Camada({
  snack,
  toast,
  celebracao,
  fecharSnack,
  fecharCelebracao,
}: {
  snack: Snackbar | null;
  toast: { id: number; texto: string } | null;
  celebracao: Celebracao | null;
  fecharSnack: () => void;
  fecharCelebracao: () => void;
}) {
  const { cores, sombras, esquema } = useTema();
  const insets = useSafeAreaInsets();
  // o snackbar usa as cores invertidas; a ação leva o acento do outro tema
  const acentoInverso = esquema === "escuro" ? coresClaro.acento : coresEscuro.acento;
  const caixa = {
    backgroundColor: cores.texto,
    borderRadius: raio.sm,
    paddingHorizontal: espaco[4],
    paddingVertical: espaco[3],
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: espaco[3],
    ...sombras.folha,
  };
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: espaco.margem,
        right: espaco.margem,
        bottom: insets.bottom + ACIMA_DAS_ABAS_E_FAB,
        gap: espaco[2],
      }}
    >
      {celebracao ? (
        <Surgir key={celebracao.id}>
          <Pressable
            onPress={fecharCelebracao}
            accessibilityRole="alert"
            accessibilityLabel={`${celebracao.titulo} ${celebracao.texto}`}
            style={{
              backgroundColor: cores.superficieElevada,
              borderColor: cores.sucesso,
              borderWidth: 1.5,
              borderRadius: raio.md,
              padding: espaco[4],
              flexDirection: "row",
              alignItems: "center",
              gap: espaco[3],
              ...sombras.folha,
            }}
          >
            <Mascote forma={celebracao.mascote.forma} cor={celebracao.mascote.cor} expressao="feliz" tamanho={48} />
            <View style={{ flex: 1 }}>
              <Texto variante="secao">{celebracao.titulo}</Texto>
              <Texto variante="legenda" cor="textoSecundario">
                {celebracao.texto}
              </Texto>
            </View>
          </Pressable>
        </Surgir>
      ) : null}
      {toast ? (
        <Surgir key={toast.id}>
          <View accessibilityLiveRegion="polite" style={[caixa, { alignSelf: "center" }]}>
            <Texto variante="corpoForte" cor={cores.fundo}>
              {toast.texto}
            </Texto>
          </View>
        </Surgir>
      ) : null}
      {snack ? (
        <Surgir key={snack.id}>
          <View accessibilityLiveRegion="polite" style={[caixa, { paddingVertical: 0, flexWrap: "wrap" }]}>
            <Texto cor={cores.fundo} style={{ flex: 1, minWidth: 120, paddingVertical: espaco[3] }}>
              {snack.texto}
            </Texto>
            <View style={{ flexDirection: "row", marginLeft: "auto", marginRight: -espaco[2] }}>
              {[snack.extra, snack.acao].map((acao) =>
                acao ? (
                  <Pressable
                    key={acao.texto}
                    onPress={() => {
                      acao.aoTocar();
                      fecharSnack();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={acao.texto}
                    style={({ pressed }) => ({
                      minHeight: TOQUE_MINIMO,
                      minWidth: TOQUE_MINIMO,
                      paddingHorizontal: espaco[2],
                      alignItems: "center",
                      justifyContent: "center",
                      opacity: pressed ? 0.7 : 1,
                    })}
                  >
                    <Texto variante="corpoForte" cor={acentoInverso}>
                      {acao.texto}
                    </Texto>
                  </Pressable>
                ) : null,
              )}
            </View>
          </View>
        </Surgir>
      ) : null}
    </View>
  );
}

/** Entrada de 220 ms subindo um pouco; com "reduzir movimento", aparece direto. */
function Surgir({ children }: { children: ReactNode }) {
  const reduzir = useReduzirMovimento();
  const v = useRef(new Animated.Value(reduzir ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [v]);
  return (
    <Animated.View
      style={{
        opacity: v,
        transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

export function useFeedback(): ValorFeedback {
  const v = useContext(ContextoFeedback);
  if (!v) throw new Error("useFeedback fora do FeedbackProvider");
  return v;
}

