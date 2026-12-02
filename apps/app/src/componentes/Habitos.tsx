import { Moon, Plus } from "lucide-react-native";
import { Pressable, View } from "react-native";

import type { Habito } from "@/dados/tipos";
import { calcularBarraMeta } from "@/logica/barraMeta";
import { motivacaoDoHabito } from "@/logica/motivacional";
import { useTema } from "@/tema/TemaProvider";
import { espaco, raio, TOQUE_MINIMO } from "@/tema/tokens";
import { Card } from "@/ui/Card";
import { Pulsar } from "@/ui/movimento";
import { Texto } from "@/ui/Texto";

import { BarraMeta } from "./BarraMeta";
import { EstadoMotivacional } from "./EstadoMotivacional";
import { Mascote } from "./Mascote";
import { SeloOfensiva } from "./SeloOfensiva";

/**
 * Os três formatos de hábito do catálogo: CardHabito (aba Hábitos, estilo "Daily Goal"),
 * HabitoMini (faixa do Hoje, 148×120) e HabitoLinha (Ofensiva geral e widget de lista).
 * Recebem o hábito com pontos e ofensiva prontos (do domínio).
 */

export function entradaMotivacao(h: Habito) {
  return {
    pontos: h.pontosHoje,
    meta: h.meta,
    ofensiva: h.ofensiva.dias,
    folga: h.folgaHoje,
    nome: h.nome,
    mantida: h.ofensiva.mantidaHoje,
    bateuMeta: h.bateuMeta,
  };
}

/** Folga hoje e nada registrado: mostra "folga" no lugar de "x/meta". */
const deFolga = (h: Habito) => h.folgaHoje && !h.ofensiva.mantidaHoje;

/** Props da BarraMeta tiradas do hábito (níveis do domínio). */
const barra = (h: Habito) => ({
  pontos: h.pontosHoje,
  meta: h.meta,
  cor: h.mascote.cor,
  mantida: h.ofensiva.mantidaHoje,
  metaBatida: h.bateuMeta,
});

export interface CardHabitoProps {
  habito: Habito;
  aoRegistrar?: () => void;
  aoTocar?: () => void;
}

export function CardHabito({ habito: h, aoRegistrar, aoTocar }: CardHabitoProps) {
  const { cores } = useTema();
  // O "+" fica fora da área tocável do card: botão dentro de botão quebra no web e no leitor de tela.
  return (
    <Card estilo={{ gap: espaco[1] }}>
      <Pressable
        onPress={aoTocar}
        disabled={!aoTocar}
        accessibilityRole="button"
        accessibilityLabel={`Abrir ${h.nome}`}
        style={({ pressed }) => ({ gap: espaco[3], opacity: pressed ? 0.85 : 1 })}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[2] }}>
          <Mascote forma={h.mascote.forma} cor={h.mascote.cor} tamanho={22} />
          <Texto variante="corpoForte" cor="textoSecundario" style={{ flex: 1 }}>
            {h.nome}
          </Texto>
          <Pulsar gatilho={h.ofensiva.mantidaHoje}>
            <SeloOfensiva dias={h.ofensiva.dias} mantidaHoje={h.ofensiva.mantidaHoje} mostrarTexto />
          </Pulsar>
        </View>
        <EstadoMotivacional motivacao={motivacaoDoHabito(entradaMotivacao(h))} mascote={h.mascote} />
        <BarraMeta {...barra(h)} />
      </Pressable>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Texto variante="legenda" cor="textoSecundario" numerico>
          {h.folgaHoje ? "Folga hoje · " : ""}Semana {h.semana.diasComMeta}/{h.semana.diasAtivos}
        </Texto>
        {aoRegistrar ? (
          <Pressable
            onPress={aoRegistrar}
            accessibilityRole="button"
            accessibilityLabel={`Registrar algo avulso em ${h.nome}`}
            style={({ pressed }) => ({
              width: TOQUE_MINIMO,
              height: TOQUE_MINIMO,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: raio.pill,
                borderWidth: 1.5,
                borderColor: cores.borda,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Plus size={20} color={cores.acento} strokeWidth={2.5} />
            </View>
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}

export function HabitoMini({ habito: h, aoTocar }: { habito: Habito; aoTocar?: () => void }) {
  const { cores } = useTema();
  const b = calcularBarraMeta(h.pontosHoje, h.meta);
  const folga = deFolga(h);
  return (
    <Card
      aoTocar={aoTocar}
      rotulo={`${h.nome}, ${folga ? "folga hoje" : b.rotulo}`}
      estilo={{ width: 148, height: 120, padding: espaco[3] }}
    >
      <View style={{ flex: 1, justifyContent: "space-between" }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
          <Mascote
            forma={h.mascote.forma}
            cor={h.mascote.cor}
            tamanho={32}
            expressao={h.bateuMeta ? "feliz" : h.ofensiva.mantidaHoje ? "neutra" : "sonolenta"}
          />
          <Pulsar gatilho={h.ofensiva.mantidaHoje}>
            <SeloOfensiva dias={h.ofensiva.dias} mantidaHoje={h.ofensiva.mantidaHoje} variante="minimo" />
          </Pulsar>
        </View>
        <Texto variante="corpoForte" numberOfLines={1}>
          {h.nome}
        </Texto>
        <View style={{ gap: 4 }}>
          <BarraMeta {...barra(h)} tamanho="compacta" />
          {folga ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Moon size={13} color={cores.textoSecundario} strokeWidth={2} />
              <Texto variante="legenda" cor="textoSecundario">
                Folga hoje
              </Texto>
            </View>
          ) : (
            <Texto variante="legenda" cor={h.bateuMeta ? "sucesso" : "textoSecundario"} numerico>
              {Math.min(h.pontosHoje, h.meta)}/{h.meta}
            </Texto>
          )}
        </View>
      </View>
    </Card>
  );
}

export function HabitoLinha({ habito: h, aoTocar }: { habito: Habito; aoTocar?: () => void }) {
  const b = calcularBarraMeta(h.pontosHoje, h.meta);
  return (
    <Pressable
      onPress={aoTocar}
      disabled={!aoTocar}
      accessibilityRole="button"
      accessibilityLabel={`${h.nome}, ${deFolga(h) ? "folga hoje" : b.rotulo}, ofensiva de ${h.ofensiva.dias} ${h.ofensiva.dias === 1 ? "dia" : "dias"}`}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: espaco[3],
        minHeight: TOQUE_MINIMO + 4,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Mascote forma={h.mascote.forma} cor={h.mascote.cor} tamanho={28} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Texto variante="corpoForte" numberOfLines={1}>
            {h.nome}
          </Texto>
          <Texto variante="legenda" cor={h.bateuMeta ? "sucesso" : "textoSecundario"} numerico>
            {deFolga(h) ? "folga" : `${Math.min(h.pontosHoje, h.meta)}/${h.meta}`}
          </Texto>
        </View>
        <BarraMeta {...barra(h)} tamanho="compacta" />
      </View>
      <SeloOfensiva dias={h.ofensiva.dias} mantidaHoje={h.ofensiva.mantidaHoje} variante="minimo" />
    </Pressable>
  );
}
