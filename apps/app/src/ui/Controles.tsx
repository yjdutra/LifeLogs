import { Check, Minus, Plus } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, Switch, View } from "react-native";

import { LETRAS_SEMANA } from "@/lib/datas";
import { useTema } from "@/tema/TemaProvider";
import { espaco, raio, TOQUE_MINIMO } from "@/tema/tokens";

import { BotaoIcone } from "./Botao";
import { Texto } from "./Texto";

/** Controles dos formulários: segmentado, chip de opção, interruptor, passo −/+ e dias da semana. */

export function Segmentado<T extends string>({
  opcoes,
  valor,
  aoMudar,
  rotulo,
}: {
  opcoes: readonly { id: T; texto: string; desabilitado?: boolean }[];
  valor: T;
  aoMudar: (v: T) => void;
  rotulo?: string;
}) {
  const { cores } = useTema();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={rotulo}
      style={{ flexDirection: "row", backgroundColor: cores.chipFundo, borderRadius: raio.sm, padding: 3 }}
    >
      {opcoes.map((o) => {
        const sel = valor === o.id;
        return (
          <Pressable
            key={o.id}
            onPress={() => aoMudar(o.id)}
            disabled={o.desabilitado}
            accessibilityRole="tab"
            accessibilityLabel={o.texto}
            accessibilityState={{ selected: sel, disabled: !!o.desabilitado }}
            style={{
              flex: 1,
              minHeight: TOQUE_MINIMO - 6,
              borderRadius: raio.sm - 2,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: sel ? cores.superficieElevada : "transparent",
              opacity: o.desabilitado ? 0.4 : 1,
            }}
          >
            <Texto variante="legenda" peso={600} cor={sel ? "texto" : "textoSecundario"}>
              {o.texto}
            </Texto>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Chip tocável; `selecionado` usa o acento suave. */
export function ChipOpcao({
  texto,
  selecionado,
  aoTocar,
  icone,
  rotulo,
}: {
  texto: string;
  selecionado?: boolean;
  aoTocar: () => void;
  icone?: ReactNode;
  rotulo?: string;
}) {
  const { cores } = useTema();
  return (
    <Pressable
      onPress={aoTocar}
      accessibilityRole="button"
      accessibilityLabel={rotulo ?? texto}
      accessibilityState={{ selected: !!selecionado }}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: espaco[1],
        minHeight: 36,
        paddingHorizontal: espaco[3],
        borderRadius: raio.pill,
        borderWidth: 1,
        borderColor: selecionado ? cores.acento : cores.borda,
        backgroundColor: selecionado ? cores.acentoSuave : "transparent",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {icone}
      <Texto variante="legenda" peso={600} cor={selecionado ? "acento" : "texto"}>
        {texto}
      </Texto>
    </Pressable>
  );
}

export function Interruptor({
  rotulo,
  valor,
  aoMudar,
  dica,
  somenteLeitura,
}: {
  rotulo: string;
  valor: boolean;
  aoMudar?: (v: boolean) => void;
  dica?: string;
  /** Mostra um estado que mora fora do app (ex.: a permissão do sistema). */
  somenteLeitura?: boolean;
}) {
  const { cores } = useTema();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: TOQUE_MINIMO, gap: espaco[3] }}>
      <View style={{ flex: 1 }}>
        <Texto>{rotulo}</Texto>
        {dica ? (
          <Texto variante="legenda" cor="textoSecundario">
            {dica}
          </Texto>
        ) : null}
      </View>
      <Switch
        value={valor}
        onValueChange={aoMudar}
        disabled={somenteLeitura || !aoMudar}
        accessibilityLabel={rotulo}
        trackColor={{ true: cores.acento, false: cores.borda }}
        thumbColor={cores.superficie}
      />
    </View>
  );
}

/** Passo −/+ com o valor no meio (meta do hábito, "a cada N", "após N"). */
export function Passo({
  valor,
  min,
  max,
  aoMudar,
  rotulo,
  sufixo,
}: {
  valor: number;
  min: number;
  max: number;
  aoMudar: (v: number) => void;
  rotulo: string;
  sufixo?: string;
}) {
  const { cores } = useTema();
  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel={rotulo}
      accessibilityValue={{ min, max, now: valor, text: sufixo ? `${valor} ${sufixo}` : String(valor) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === "increment") aoMudar(Math.min(max, valor + 1));
        if (e.nativeEvent.actionName === "decrement") aoMudar(Math.max(min, valor - 1));
      }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        borderRadius: raio.pill,
        backgroundColor: cores.chipFundo,
        alignSelf: "flex-start",
      }}
    >
      <BotaoIcone
        icone={Minus}
        rotulo={`Diminuir ${rotulo.toLowerCase()}`}
        desabilitado={valor <= min}
        aoTocar={() => aoMudar(Math.max(min, valor - 1))}
      />
      <Texto variante="secao" numerico style={{ minWidth: 32, textAlign: "center" }}>
        {valor}
      </Texto>
      <BotaoIcone
        icone={Plus}
        rotulo={`Aumentar ${rotulo.toLowerCase()}`}
        desabilitado={valor >= max}
        aoTocar={() => aoMudar(Math.min(max, valor + 1))}
      />
    </View>
  );
}

const NOMES_DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Chips S T Q Q S S D (segunda primeiro). Valores 0 = domingo … 6 = sábado. */
export function DiasDaSemana({ valor, aoAlternar }: { valor: readonly number[]; aoAlternar: (dia: number) => void }) {
  const { cores } = useTema();
  const ordem = [1, 2, 3, 4, 5, 6, 0];
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      {ordem.map((dia, i) => {
        const sel = valor.includes(dia);
        return (
          <Pressable
            key={dia}
            onPress={() => aoAlternar(dia)}
            accessibilityRole="checkbox"
            accessibilityLabel={NOMES_DIAS[dia]}
            accessibilityState={{ checked: sel }}
            style={{ width: TOQUE_MINIMO - 4, height: TOQUE_MINIMO - 4, alignItems: "center", justifyContent: "center" }}
          >
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: raio.pill,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: sel ? cores.acento : "transparent",
                borderWidth: sel ? 0 : 1.5,
                borderColor: cores.borda,
              }}
            >
              <Texto variante="legenda" peso={700} cor={sel ? cores.sobreAcento : "textoSecundario"}>
                {LETRAS_SEMANA[i]}
              </Texto>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Opção de lista com marca de seleção (radio ou checkbox). */
export function LinhaOpcao({
  texto,
  legenda,
  selecionado,
  aoTocar,
  multipla,
  esquerda,
  direita,
}: {
  texto: string;
  legenda?: string;
  selecionado: boolean;
  aoTocar: () => void;
  multipla?: boolean;
  esquerda?: ReactNode;
  direita?: ReactNode;
}) {
  const { cores } = useTema();
  return (
    <Pressable
      onPress={aoTocar}
      accessibilityRole={multipla ? "checkbox" : "radio"}
      accessibilityLabel={texto}
      accessibilityState={multipla ? { checked: selecionado } : { selected: selecionado }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: espaco[3],
        minHeight: TOQUE_MINIMO,
        paddingVertical: espaco[1],
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {esquerda}
      <View style={{ flex: 1 }}>
        <Texto peso={selecionado ? 600 : undefined}>
          {texto}
        </Texto>
        {legenda ? (
          <Texto variante="legenda" cor="textoSecundario">
            {legenda}
          </Texto>
        ) : null}
      </View>
      {direita}
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: multipla ? raio.xs : raio.pill,
          borderWidth: 2,
          borderColor: selecionado ? cores.acento : cores.borda,
          backgroundColor: selecionado ? cores.acento : "transparent",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {selecionado ? <Check size={14} color={cores.sobreAcento} strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
}

/** Rótulo pequeno de seção dentro de um formulário. */
export function RotuloDeCampo({ children }: { children: string }) {
  return (
    <Texto variante="legenda" cor="textoSecundario" style={{ marginTop: espaco[1] }}>
      {children}
    </Texto>
  );
}
