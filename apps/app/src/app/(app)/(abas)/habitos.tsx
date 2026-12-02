import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { useArquivados } from "@/api/leituras";
import { CardHabito } from "@/componentes/Habitos";
import { CardOfensiva } from "@/componentes/CardOfensiva";
import { EstadoVazio } from "@/componentes/EstadoVazio";
import { useDados } from "@/estado/DadosProvider";
import { FolhaAvulso, FolhaFormulario } from "@/folhas/Folhas";
import { espaco } from "@/tema/tokens";
import { Botao } from "@/ui/Botao";
import { FAB } from "@/ui/FAB";
import { Tela } from "@/ui/Tela";
import { Texto } from "@/ui/Texto";

export default function Habitos() {
  const { dados, habito } = useDados();
  const arquivados = useArquivados().data ?? 0;
  const [avulsoDe, setAvulsoDe] = useState<string | null>(null);
  const [formulario, setFormulario] = useState(false);
  // Ativos hoje primeiro, depois os de folga; dentro de cada grupo, a ordem de criação.
  const ordenados = [...dados.habitos.filter((h) => !h.folgaHoje), ...dados.habitos.filter((h) => h.folgaHoje)];
  const g = dados.geral;

  return (
    <Tela
      titulo="Hábitos"
      direita={<Botao texto="Novo" variante="texto" aoTocar={() => router.push("/habito/novo")} />}
      sobreposto={<FAB rotulo="Registrar algo avulso" aoTocar={() => setFormulario(true)} />}
    >
      {dados.habitos.length === 0 ? (
        <EstadoVazio titulo="Crie seu primeiro hábito" acao={{ texto: "Criar hábito", aoTocar: () => router.push("/habito/novo") }}>
          <View style={{ gap: espaco[1] }}>
            {[
              "Fácil 1 · Média 2 · Difícil 3",
              "Meta: 4 pontos por dia (ajustável por hábito)",
              "1 item já mantém a ofensiva",
            ].map((l) => (
              <Texto key={l} variante="legenda" cor="textoSecundario" alinhar="center">
                {l}
              </Texto>
            ))}
          </View>
        </EstadoVazio>
      ) : (
        <>
          <CardOfensiva
            escopo="geral"
            dias={g.ofensiva.dias}
            mantidaHoje={g.ofensiva.mantidaHoje}
            recorde={g.ofensiva.recorde}
            semana={g.semana.estados}
            metasSemana={g.semana.diasComMeta}
            diasAtivosSemana={g.semana.diasAtivos}
            aoTocar={() => router.push("/ofensiva")}
          />
          {ordenados.map((h) => (
            <CardHabito
              key={h.id}
              habito={h}
              aoTocar={() => router.push(`/habito/${h.id}`)}
              aoRegistrar={() => setAvulsoDe(h.id)}
            />
          ))}
          {/* A lista de arquivados (e o desarquivar) ainda não tem tela. */}
          <Botao texto={`Arquivados (${arquivados})`} variante="texto" desabilitado dica="Em breve" />
        </>
      )}
      <FolhaAvulso habito={avulsoDe ? (habito(avulsoDe) ?? null) : null} aoFechar={() => setAvulsoDe(null)} />
      <FolhaFormulario visivel={formulario} tipoInicial="avulso" aoFechar={() => setFormulario(false)} />
    </Tela>
  );
}
