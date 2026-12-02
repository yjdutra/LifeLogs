import { Check } from "lucide-react-native";
import { View } from "react-native";

import type { EstadoDoDia } from "@/dados/tipos";
import { bolinhasDaSemana, type EstadoBolinha } from "@/logica/semana";
import { useTema } from "@/tema/TemaProvider";
import { Texto } from "@/ui/Texto";

export interface BolinhasSemanaProps {
  /** Estados do domínio de segunda a domingo. */
  dias: readonly EstadoDoDia[];
  tamanho?: number;
}

const NOMES = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

const ROTULO: Record<EstadoBolinha, string> = {
  meta: "meta batida",
  mantida: "ofensiva mantida",
  nada: "sem registro",
  folga: "folga",
  hojePendente: "hoje, pendente",
  futuro: "ainda não chegou",
};

/** As 7 bolinhas da semana (estilo do widget de ofensiva). Estáticas. */
export function BolinhasSemana({ dias, tamanho = 28 }: BolinhasSemanaProps) {
  const { cores } = useTema();
  const bolinhas = bolinhasDaSemana(dias);
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 4 }}>
      {bolinhas.map((b, i) => {
        const base = {
          width: tamanho,
          height: tamanho,
          borderRadius: tamanho / 2,
          alignItems: "center" as const,
          justifyContent: "center" as const,
        };
        let estilo = {};
        let conteudo = null;
        const letra = (cor: string) => (
          <Texto variante="micro" cor={cor}>
            {b.letra}
          </Texto>
        );
        switch (b.estado) {
          case "meta":
            estilo = { backgroundColor: cores.fogo };
            conteudo = <Check size={tamanho * 0.55} color={cores.sobreFogo} strokeWidth={3} />;
            break;
          case "mantida":
            estilo = { borderWidth: 2, borderColor: cores.fogo };
            conteudo = <Check size={tamanho * 0.5} color={cores.fogo} strokeWidth={3} />;
            break;
          case "nada":
            estilo = { backgroundColor: cores.chipFundo };
            conteudo = letra(cores.textoSecundario);
            break;
          case "folga":
            conteudo = (
              <View
                style={{
                  width: tamanho * 0.45,
                  height: 2.5,
                  borderRadius: 2,
                  backgroundColor: cores.apagado,
                }}
              />
            );
            break;
          case "hojePendente":
            estilo = { borderWidth: 2, borderColor: cores.fogo };
            conteudo = letra(cores.fogo);
            break;
          case "futuro":
            estilo = { borderWidth: 1.5, borderColor: cores.borda };
            conteudo = letra(cores.textoTerciario);
            break;
        }
        return (
          <View
            key={i}
            accessible
            accessibilityLabel={`${NOMES[i]}: ${ROTULO[b.estado]}`}
            style={[base, estilo]}
          >
            {conteudo}
          </View>
        );
      })}
    </View>
  );
}
