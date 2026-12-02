import { Ban, CircleCheck, CircleDashed, CircleX, type LucideIcon } from "lucide-react-native";
import { Pressable, View } from "react-native";

import type { StatusDoItem, TipoDeItem } from "@/dados/tipos";
import { useTema } from "@/tema/TemaProvider";
import { espaco, TOQUE_MINIMO } from "@/tema/tokens";
import { Texto } from "@/ui/Texto";

export interface StatusDoDiaProps {
  status: StatusDoItem;
  tipo: TipoDeItem;
  editavel?: boolean;
  aoTocar?: () => void;
}

type Visual = { icone: LucideIcon; cor: "sucesso" | "perigo" | "textoTerciario" | "textoSecundario"; rotulo: string };

export function visualDoStatus(status: StatusDoItem, tipo: TipoDeItem): Visual {
  const evento = tipo === "evento";
  switch (status) {
    case "concluida":
    case "fui":
      return { icone: CircleCheck, cor: "sucesso", rotulo: evento ? "Fui" : "Feito" };
    case "faltou":
    case "naoFui":
      return { icone: CircleX, cor: "perigo", rotulo: evento ? "Não fui" : "Faltou" };
    case "cancelado":
      return { icone: Ban, cor: "textoTerciario", rotulo: "Cancelado" };
    default:
      return { icone: CircleDashed, cor: "textoSecundario", rotulo: "Sem registro" };
  }
}

/** Status de um dia passado: feito · faltou · sem registro · cancelado. */
export function StatusDoDia({ status, tipo, editavel, aoTocar }: StatusDoDiaProps) {
  const { cores } = useTema();
  const v = visualDoStatus(status, tipo);
  const conteudo = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[1] }}>
      <v.icone size={18} color={cores[v.cor]} strokeWidth={2} />
      <Texto variante="legenda" cor={v.cor}>
        {v.rotulo}
      </Texto>
    </View>
  );
  if (!editavel) return conteudo;
  return (
    <Pressable
      onPress={aoTocar}
      accessibilityRole="button"
      accessibilityLabel={`${v.rotulo}. Tocar para mudar`}
      style={{ minHeight: TOQUE_MINIMO, justifyContent: "center" }}
    >
      {conteudo}
    </Pressable>
  );
}
