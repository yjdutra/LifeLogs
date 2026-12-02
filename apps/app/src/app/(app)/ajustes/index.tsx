import Constants from "expo-constants";
import { router } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Pressable, View } from "react-native";

import { useSessao } from "@/estado/SessaoProvider";
import { fusoDoUsuario } from "@/lib/relogio";
import { type PreferenciaAparencia, useTema } from "@/tema/TemaProvider";
import { espaco, raio, TOQUE_MINIMO } from "@/tema/tokens";
import { Botao } from "@/ui/Botao";
import { Card } from "@/ui/Card";
import { Secao, Tela } from "@/ui/Tela";
import { Texto } from "@/ui/Texto";

const OPCOES: { id: PreferenciaAparencia; texto: string }[] = [
  { id: "sistema", texto: "Sistema" },
  { id: "claro", texto: "Claro" },
  { id: "escuro", texto: "Escuro" },
];

/** Ajustes (§3.12). Funcionam Aparência e Conta (Sair); o resto é estrutura. */
export default function Ajustes() {
  const { cores, preferencia, definirPreferencia } = useTema();
  const { usuario, sair } = useSessao();
  const [saindo, setSaindo] = useState(false);
  const fuso = fusoDoUsuario();
  return (
    <Tela voltar titulo="Ajustes">
      <Secao titulo="Aparência" />
      <Card>
        <View
          accessibilityRole="radiogroup"
          style={{ flexDirection: "row", backgroundColor: cores.chipFundo, borderRadius: raio.sm, padding: 3 }}
        >
          {OPCOES.map((o) => {
            const sel = preferencia === o.id;
            return (
              <Pressable
                key={o.id}
                onPress={() => definirPreferencia(o.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: sel }}
                accessibilityLabel={`Aparência: ${o.texto}`}
                style={{
                  flex: 1,
                  minHeight: TOQUE_MINIMO,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: raio.sm - 2,
                  backgroundColor: sel ? cores.acento : "transparent",
                }}
              >
                <Texto variante="corpoForte" cor={sel ? cores.sobreAcento : "textoSecundario"}>
                  {o.texto}
                </Texto>
              </Pressable>
            );
          })}
        </View>
        <Texto variante="legenda" cor="textoTerciario" style={{ marginTop: espaco[2] }}>
          Os widgets seguem a mesma escolha.
        </Texto>
      </Card>

      <Secao titulo="Conta" />
      <Card>
        <Linha rotulo="E-mail" valor={usuario?.email ?? "—"} />
        <Botao
          texto="Sair"
          variante="texto"
          perigo
          carregando={saindo}
          aoTocar={() => {
            setSaindo(true);
            // Ao sair, a raiz troca para o Login e esta tela desmonta.
            void sair();
          }}
        />
      </Card>

      <Secao titulo="Geral" />
      <Card estilo={{ paddingVertical: espaco[1] }}>
        <Pressable
          onPress={() => router.push("/ajustes/notificacoes")}
          accessibilityRole="button"
          style={{ flexDirection: "row", alignItems: "center", minHeight: TOQUE_MINIMO }}
        >
          <Texto style={{ flex: 1 }}>Notificações</Texto>
          <ChevronRight size={20} color={cores.textoSecundario} />
        </Pressable>
        <Linha rotulo="Fuso horário" valor={fuso} />
        <Linha rotulo="Widgets" valor="Em breve" />
        <Linha rotulo="Versão" valor={Constants.expoConfig?.version ?? "—"} />
      </Card>
    </Tela>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: TOQUE_MINIMO, gap: espaco[3] }}>
      <Texto style={{ flex: 1 }}>{rotulo}</Texto>
      <Texto cor="textoSecundario" numberOfLines={1}>
        {valor}
      </Texto>
    </View>
  );
}
