import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useMemo, useRef } from "react";
import { PanResponder, Pressable, View } from "react-native";

import type { DataCivil } from "@/dados/tipos";
import { LETRAS_SEMANA, legendaLonga, mesDe, somarMeses, tituloDoMes } from "@/lib/datas";
import { type CelulaMes, type MarcadorDoDia, montarCalendarioMes, type PontoDoDia } from "@/logica/calendarioMes";
import { useTema } from "@/tema/TemaProvider";
import { espaco } from "@/tema/tokens";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Card } from "@/ui/Card";
import { Texto } from "@/ui/Texto";

export type { MarcadorDoDia } from "@/logica/calendarioMes";

export interface CalendarioMesProps {
  /** "AAAA-MM" mostrado. */
  mes: string;
  selecionado: DataCivil;
  hoje: DataCivil;
  /** Por data: pior status do dia (passado) ou "temItens". Data ausente = sem itens. */
  marcadores?: Readonly<Record<DataCivil, MarcadorDoDia>>;
  aoSelecionar: (data: DataCivil) => void;
  aoTrocarMes: (mes: string) => void;
}

/** Célula com alvo de toque ≥ 44 dp (§3.3). */
const ALTURA = 48;
const CIRCULO = 34;
const PONTO = 5;
/** Deslocamento horizontal que conta como deslizar para trocar de mês. */
const DESLIZE = 50;

const NOME_PONTO: Record<Exclude<PontoDoDia, null>, string> = {
  feito: "feito",
  semRegistro: "sem registro",
  faltou: "faltou",
  neutro: "tem itens",
};

/**
 * Calendário do mês da Agenda (§3.3), semana começando na segunda. Dias dos meses vizinhos
 * ficam em texto terciário e, tocados, trocam de mês e selecionam. Setas e deslizar trocam de mês;
 * o botão "Hoje" aparece quando o selecionado não é hoje ou o mês visto não é o de hoje.
 */
export function CalendarioMes({ mes, selecionado, hoje, marcadores, aoSelecionar, aoTrocarMes }: CalendarioMesProps) {
  const { cores } = useTema();
  const semanas = montarCalendarioMes(mes, selecionado, hoje, marcadores);

  const selecionar = (data: DataCivil) => {
    if (mesDe(data) !== mes) aoTrocarMes(mesDe(data));
    aoSelecionar(data);
  };

  // O PanResponder é criado uma vez; a ref mantém o mês e o callback atuais.
  const trocar = useRef((_n: number) => {});
  trocar.current = (n) => aoTrocarMes(somarMeses(mes, n));
  const deslizar = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 20 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, g) => {
          if (g.dx <= -DESLIZE) trocar.current(1);
          else if (g.dx >= DESLIZE) trocar.current(-1);
        },
      }),
    [],
  );

  return (
    <Card estilo={{ paddingHorizontal: espaco[2], paddingTop: espaco[2], paddingBottom: espaco[2] }}>
      <View {...deslizar.panHandlers}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: espaco[2] }}>
          <Texto variante="secao" accessibilityRole="header" style={{ flex: 1 }}>
            {tituloDoMes(mes)}
          </Texto>
          {selecionado !== hoje || mes !== mesDe(hoje) ? (
            <Botao texto="Hoje" variante="texto" aoTocar={() => selecionar(hoje)} />
          ) : null}
          <BotaoIcone
            icone={ChevronLeft}
            rotulo="Mês anterior"
            aoTocar={() => aoTrocarMes(somarMeses(mes, -1))}
            cor={cores.textoSecundario}
          />
          <BotaoIcone
            icone={ChevronRight}
            rotulo="Próximo mês"
            aoTocar={() => aoTrocarMes(somarMeses(mes, 1))}
            cor={cores.textoSecundario}
          />
        </View>
        <View style={{ flexDirection: "row" }}>
          {LETRAS_SEMANA.map((l, i) => (
            <View key={i} style={{ flex: 1, alignItems: "center", paddingVertical: espaco[1] }}>
              <Texto variante="micro" cor="textoTerciario">
                {l}
              </Texto>
            </View>
          ))}
        </View>
        {semanas.map((semana) => (
          <View key={semana[0]?.data} style={{ flexDirection: "row" }}>
            {semana.map((c) => (
              <Dia key={c.data} celula={c} aoTocar={selecionar} />
            ))}
          </View>
        ))}
      </View>
    </Card>
  );
}

function Dia({ celula: c, aoTocar }: { celula: CelulaMes; aoTocar: (d: DataCivil) => void }) {
  const { cores } = useTema();
  const corNumero = c.selecionado ? cores.sobreAcento : c.doMes ? cores.texto : cores.textoTerciario;
  const corPonto: Record<Exclude<PontoDoDia, null>, string> = {
    feito: cores.sucesso,
    faltou: cores.perigo,
    semRegistro: cores.textoSecundario,
    neutro: cores.textoSecundario,
  };
  const rotulo = [
    legendaLonga(c.data),
    c.ehHoje ? "hoje" : null,
    c.ponto ? NOME_PONTO[c.ponto] : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Pressable
      onPress={() => aoTocar(c.data)}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={{ selected: c.selecionado }}
      style={({ pressed }) => ({
        flex: 1,
        height: ALTURA,
        alignItems: "center",
        paddingTop: 3,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View
        style={{
          width: CIRCULO,
          height: CIRCULO,
          borderRadius: CIRCULO / 2,
          backgroundColor: c.selecionado ? cores.acento : undefined,
          borderWidth: c.ehHoje && !c.selecionado ? 2 : 0,
          borderColor: cores.acento,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Texto variante="corpoForte" cor={corNumero} numerico>
          {c.numero}
        </Texto>
      </View>
      {c.ponto ? (
        <View
          testID={`ponto-${c.data}-${c.ponto}`}
          style={{
            marginTop: 3,
            width: PONTO,
            height: PONTO,
            borderRadius: PONTO / 2,
            // sem registro é anel (como o circle-dashed do StatusDoDia); os outros, ponto cheio
            backgroundColor: c.ponto === "semRegistro" ? undefined : corPonto[c.ponto],
            borderWidth: c.ponto === "semRegistro" ? 1.5 : 0,
            borderColor: corPonto[c.ponto],
          }}
        />
      ) : null}
    </Pressable>
  );
}
