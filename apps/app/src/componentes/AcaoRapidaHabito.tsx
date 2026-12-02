import { Check, Plus } from "lucide-react-native";
import { Pressable, View } from "react-native";

import type { Habito, Item } from "@/dados/tipos";
import { useTema } from "@/tema/TemaProvider";
import { espaco, raio, TOQUE_MINIMO } from "@/tema/tokens";
import { Texto } from "@/ui/Texto";

import { Pips } from "./DificuldadeChip";

export interface AcaoRapidaHabitoProps {
  habito: Pick<Habito, "id" | "nome">;
  /** Atividade vinculada pendente hoje (`proximoItemPendente`); sem ela, o botão é "+1". */
  proximoItemPendente?: Pick<Item, "id" | "titulo">;
  aoConcluir?: (itemId: string) => void;
  /** Registro avulso fácil (+1). */
  aoRegistrar?: () => void;
}

/**
 * Um toque resolve o hábito (§4, widget Hábitos 2x2 e notificação de ofensiva em risco):
 * "Concluir Duolingo" se há atividade vinculada pendente hoje, senão "+1" (avulso fácil).
 * Estático, sem animação nem gesto: vai para o widget.
 */
export function AcaoRapidaHabito({ habito, proximoItemPendente: item, aoConcluir, aoRegistrar }: AcaoRapidaHabitoProps) {
  const { cores } = useTema();
  const concluir = !!item;
  const aoTocar = item ? (aoConcluir ? () => aoConcluir(item.id) : undefined) : aoRegistrar;
  const corTexto = concluir ? cores.sobreAcento : cores.texto;
  return (
    <Pressable
      onPress={aoTocar}
      disabled={!aoTocar}
      accessibilityRole="button"
      accessibilityLabel={
        item ? `Concluir ${item.titulo}, ${habito.nome}` : `Registrar +1, fácil, em ${habito.nome}`
      }
      style={({ pressed }) => ({
        minHeight: TOQUE_MINIMO,
        borderRadius: raio.pill,
        paddingHorizontal: espaco[4],
        backgroundColor: concluir ? cores.acento : cores.chipFundo,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[2] }}>
        {concluir ? (
          <Check size={18} color={corTexto} strokeWidth={2.5} />
        ) : (
          <Plus size={18} color={corTexto} strokeWidth={2.5} />
        )}
        <Texto variante="corpoForte" cor={corTexto} numberOfLines={1} style={{ flexShrink: 1 }}>
          {item ? `Concluir ${item.titulo}` : "1"}
        </Texto>
        {concluir ? null : <Pips nivel="facil" />}
      </View>
    </Pressable>
  );
}
