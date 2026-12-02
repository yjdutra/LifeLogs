import type { LucideIcon } from "lucide-react-native";
import { View } from "react-native";

import { useTema } from "@/tema/TemaProvider";
import { espaco, raio } from "@/tema/tokens";
import { Texto } from "@/ui/Texto";

export interface ContadorMesProps {
  icone: LucideIcon;
  corIcone?: "fogo" | "sucesso" | "acento";
  valor: number;
  rotulo: string;
  /** "RECORDE" em chip fogo sobre o contador. */
  selo?: string;
}

/** "16 · Dias com meta", como "Days practiced" do Duolingo. */
export function ContadorMes({ icone: Icone, corIcone = "fogo", valor, rotulo, selo }: ContadorMesProps) {
  const { cores, esquema } = useTema();
  return (
    <View style={{ flex: 1, paddingTop: selo ? 10 : 0 }}>
      <View
        style={{
          borderWidth: esquema === "escuro" ? 1 : 1.5,
          borderColor: cores.borda,
          backgroundColor: cores.superficie,
          borderRadius: raio.md,
          padding: espaco[3],
          gap: 2,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[2] }}>
          <View
            style={{
              width: 22,
              height: 22,
              borderRadius: 11,
              backgroundColor: cores[corIcone],
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icone
              size={14}
              color={corIcone === "fogo" ? cores.sobreFogo : corIcone === "acento" ? cores.sobreAcento : cores.superficie}
              strokeWidth={3}
            />
          </View>
          <Texto variante="titulo" numerico>
            {valor}
          </Texto>
        </View>
        <Texto variante="legenda" cor="textoSecundario">
          {rotulo}
        </Texto>
      </View>
      {selo ? (
        <View
          style={{
            position: "absolute",
            top: 0,
            alignSelf: "center",
            backgroundColor: cores.fogo,
            borderRadius: raio.xs,
            paddingHorizontal: espaco[2],
            paddingVertical: 2,
          }}
        >
          <Texto variante="micro" cor={cores.sobreFogo} caixaAlta>
            {selo}
          </Texto>
        </View>
      ) : null}
    </View>
  );
}
