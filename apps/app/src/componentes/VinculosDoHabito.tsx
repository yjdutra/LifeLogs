import { Repeat } from "lucide-react-native";
import { View } from "react-native";

import { useVinculos } from "@/api/leituras";
import { useTema } from "@/tema/TemaProvider";
import { espaco, TOQUE_MINIMO } from "@/tema/tokens";
import { Botao } from "@/ui/Botao";
import { LinhasCarregando } from "@/ui/Estados";
import { Texto } from "@/ui/Texto";

import { DificuldadeChip } from "./DificuldadeChip";

/** "O que conta para este hábito" (`GET /habits/:id`, `links`): título, série e dificuldade. */
export function VinculosDoHabito({ habitoId }: { habitoId: string }) {
  const { cores } = useTema();
  const consulta = useVinculos(habitoId);
  if (consulta.isPending) return <LinhasCarregando quantas={2} />;
  if (consulta.isError) {
    return (
      <View style={{ gap: espaco[1] }}>
        <Texto variante="legenda" cor="textoSecundario">
          Não deu para carregar.
        </Texto>
        <Botao texto="Tentar de novo" variante="texto" aoTocar={() => void consulta.refetch()} />
      </View>
    );
  }
  if (consulta.data.length === 0) {
    return (
      <Texto variante="legenda" cor="textoSecundario">
        Nenhum item da agenda conta para este hábito ainda.
      </Texto>
    );
  }
  return (
    <View>
      {consulta.data.map((v) => (
        <View key={v.id} style={{ flexDirection: "row", alignItems: "center", gap: espaco[2], minHeight: TOQUE_MINIMO }}>
          <Texto style={{ flex: 1 }} numberOfLines={1}>
            {v.titulo}
          </Texto>
          {v.serie ? <Repeat size={14} color={cores.textoSecundario} /> : null}
          <DificuldadeChip nivel={v.dificuldade} />
        </View>
      ))}
    </View>
  );
}
