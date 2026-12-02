import { useId } from "react";
import { Pressable, View, type ViewStyle } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import type { DataCivil, DiaDoHistorico } from "@/dados/tipos";
import { LETRAS_SEMANA } from "@/lib/datas";
import { type Celula, montarCalendario, type PedacoFaixa } from "@/logica/calendario";
import { useTema } from "@/tema/TemaProvider";
import { espaco } from "@/tema/tokens";
import { Texto } from "@/ui/Texto";

export interface CalendarioOfensivaProps {
  /** "AAAA-MM" */
  mes: string;
  /** Histórico com folga para os lados (a faixa atual pode vir do mês anterior). */
  dias: readonly DiaDoHistorico[];
  hoje: DataCivil;
  aoTocarDia?: (data: DataCivil) => void;
}

/** Altura da linha = área de toque mínima (48 dp, §4). */
const ALTURA = 48;
const CIRCULO = 34;
const FAIXA = 36;

/**
 * Calendário do mês no estilo da ofensiva do Duolingo, semana começando na segunda.
 * A faixa contínua liga dias seguidos mantidos; a sequência atual usa o gradiente de
 * fogo e as anteriores, fogoSuave. Folga no meio deixa a faixa tracejada.
 */
export function CalendarioOfensiva({ mes, dias, hoje, aoTocarDia }: CalendarioOfensivaProps) {
  const linhas = montarCalendario(mes, dias, hoje);
  return (
    <View style={{ gap: espaco[1] }}>
      <View style={{ flexDirection: "row" }}>
        {LETRAS_SEMANA.map((l, i) => (
          <View key={i} style={{ flex: 1, alignItems: "center", paddingVertical: espaco[1] }}>
            <Texto variante="micro" cor="textoTerciario">
              {l}
            </Texto>
          </View>
        ))}
      </View>
      {linhas.map((linha, i) => (
        <View key={i} style={{ height: ALTURA, flexDirection: "row" }}>
          {linha.faixas.map((f, j) => (
            <Faixa key={j} pedaco={f} />
          ))}
          {linha.celulas.map((c, j) =>
            c ? (
              <Dia key={j} celula={c} aoTocar={aoTocarDia} />
            ) : (
              <View key={j} style={{ flex: 1 }} />
            ),
          )}
        </View>
      ))}
    </View>
  );
}

function Faixa({ pedaco: f }: { pedaco: PedacoFaixa }) {
  const { cores } = useTema();
  const id = useId().replace(/:/g, "");
  const raioEsq = f.arredondaInicio ? FAIXA / 2 : 0;
  const raioDir = f.arredondaFim ? FAIXA / 2 : 0;
  const caixa: ViewStyle = {
    position: "absolute",
    top: (ALTURA - FAIXA) / 2,
    height: FAIXA,
    left: `${(f.inicio / 7) * 100}%`,
    width: `${((f.fim - f.inicio + 1) / 7) * 100}%`,
    borderTopLeftRadius: raioEsq,
    borderBottomLeftRadius: raioEsq,
    borderTopRightRadius: raioDir,
    borderBottomRightRadius: raioDir,
    overflow: "hidden",
  };
  if (f.tracejada) {
    return (
      <View
        style={{
          ...caixa,
          borderWidth: 1.5,
          borderStyle: "dashed",
          borderColor: f.tipo === "atual" ? cores.fogo : cores.apagado,
          borderLeftWidth: f.arredondaInicio ? 1.5 : 0,
          borderRightWidth: f.arredondaFim ? 1.5 : 0,
        }}
      />
    );
  }
  if (f.tipo === "anterior") return <View style={{ ...caixa, backgroundColor: cores.fogoSuave }} />;
  return (
    <View style={caixa}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={`faixa${id}`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={cores.fogoGradiente[1]} />
            <Stop offset="1" stopColor={cores.fogoGradiente[0]} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#faixa${id})`} />
      </Svg>
    </View>
  );
}

const NOME_ESTADO: Record<Celula["estado"], string> = {
  meta: "meta batida",
  mantida: "ofensiva mantida",
  nada: "sem registro",
  folga: "folga",
  pendente: "pendente",
  futuro: "",
  semDados: "",
};

function Dia({ celula: c, aoTocar }: { celula: Celula; aoTocar?: (d: DataCivil) => void }) {
  const { cores } = useTema();
  const naFaixaAtual = c.faixa === "atual";
  let fundo: string | undefined;
  let corNumero: string = cores.textoSecundario;
  let borda: string | undefined;
  switch (c.estado) {
    case "meta":
      fundo = cores.fogo;
      corNumero = cores.sobreFogo;
      if (naFaixaAtual) borda = "rgba(255,255,255,0.85)";
      break;
    case "mantida":
      // sobre a faixa atual o fundo é o gradiente (amarelo numa ponta): texto escuro
      if (naFaixaAtual) corNumero = cores.sobreGradiente;
      else {
        corNumero = cores.fogo;
        if (!c.faixa) fundo = cores.fogoSuave;
      }
      break;
    case "pendente":
      corNumero = cores.texto;
      break;
    case "folga":
    case "futuro":
    case "semDados":
      corNumero = cores.textoTerciario;
      break;
    case "nada":
      corNumero = cores.textoSecundario;
      break;
  }
  if (c.ehHoje) borda = cores.acento;
  const tocavel = !!aoTocar && c.estado !== "futuro";
  return (
    <Pressable
      onPress={() => aoTocar?.(c.data)}
      disabled={!tocavel}
      accessibilityRole="button"
      accessibilityLabel={`Dia ${c.numero}${c.ehHoje ? ", hoje" : ""}${NOME_ESTADO[c.estado] ? `, ${NOME_ESTADO[c.estado]}` : ""}`}
      style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
    >
      <View
        style={{
          width: CIRCULO,
          height: CIRCULO,
          borderRadius: CIRCULO / 2,
          backgroundColor: fundo,
          borderWidth: borda ? 2 : 0,
          borderColor: borda,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Texto variante="corpoForte" peso={700} cor={corNumero} numerico>
          {c.numero}
        </Texto>
      </View>
      {c.estado === "folga" ? (
        <View
          style={{
            position: "absolute",
            bottom: 2,
            width: 4,
            height: 4,
            borderRadius: 2,
            backgroundColor: cores.apagado,
          }}
        />
      ) : null}
    </Pressable>
  );
}
