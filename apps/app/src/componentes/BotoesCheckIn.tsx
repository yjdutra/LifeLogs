import { Calendar, Check, type LucideIcon, X } from "lucide-react-native";
import { Pressable, View } from "react-native";

import { useTema } from "@/tema/TemaProvider";
import { espaco, raio, TOQUE_MINIMO } from "@/tema/tokens";
import { Texto } from "@/ui/Texto";

export type ValorCheckIn = "fui" | "naoFui" | null;

export interface BotoesCheckInProps {
  valor: ValorCheckIn;
  /** Falso antes do início do evento: mostra só `calendar` e não responde. */
  habilitado: boolean;
  /** Toque no escolhido desfaz (null). */
  aoEscolher?: (v: ValorCheckIn) => void;
  titulo: string;
}

function Pilula({
  icone: Icone,
  texto,
  cor,
  fundo,
  aoTocar,
  rotulo,
}: {
  icone: LucideIcon;
  texto: string;
  cor: string;
  fundo: string;
  aoTocar?: () => void;
  rotulo: string;
}) {
  return (
    <Pressable
      onPress={aoTocar}
      disabled={!aoTocar}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      style={{ minHeight: TOQUE_MINIMO, justifyContent: "center" }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          backgroundColor: fundo,
          borderRadius: raio.pill,
          paddingHorizontal: espaco[3],
          paddingVertical: 6,
        }}
      >
        <Icone size={14} color={cor} strokeWidth={2.5} />
        <Texto variante="legenda" peso={600} cor={cor}>
          {texto}
        </Texto>
      </View>
    </Pressable>
  );
}

/** Check-in de evento em 1 toque: "Fui" e "Não fui". */
export function BotoesCheckIn({ valor, habilitado, aoEscolher, titulo }: BotoesCheckInProps) {
  const { cores } = useTema();
  if (!habilitado && valor === null) {
    return (
      <View
        accessible
        accessibilityLabel={`${titulo}: check-in depois do início`}
        style={{ width: TOQUE_MINIMO, height: TOQUE_MINIMO, alignItems: "center", justifyContent: "center" }}
      >
        <Calendar size={22} color={cores.textoTerciario} strokeWidth={2} />
      </View>
    );
  }
  if (valor === "fui") {
    return (
      <Pilula
        icone={Check}
        texto="Fui"
        cor={cores.sucesso}
        fundo={cores.sucessoSuave}
        aoTocar={aoEscolher ? () => aoEscolher(null) : undefined}
        rotulo={`Fui a ${titulo}. Tocar para desfazer`}
      />
    );
  }
  if (valor === "naoFui") {
    return (
      <Pilula
        icone={X}
        texto="Não fui"
        cor={cores.perigo}
        fundo={cores.perigoSuave}
        aoTocar={aoEscolher ? () => aoEscolher(null) : undefined}
        rotulo={`Não fui a ${titulo}. Tocar para desfazer`}
      />
    );
  }
  return (
    <View style={{ flexDirection: "row", gap: espaco[1] }}>
      <Pilula
        icone={Check}
        texto="Fui"
        cor={cores.sucesso}
        fundo={cores.chipFundo}
        aoTocar={aoEscolher ? () => aoEscolher("fui") : undefined}
        rotulo={`Fui a ${titulo}`}
      />
      <Pilula
        icone={X}
        texto="Não fui"
        cor={cores.textoSecundario}
        fundo={cores.chipFundo}
        aoTocar={aoEscolher ? () => aoEscolher("naoFui") : undefined}
        rotulo={`Não fui a ${titulo}`}
      />
    </View>
  );
}
