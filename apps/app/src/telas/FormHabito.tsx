import { router } from "expo-router";
import { X } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useArquivarHabito, useCriarHabito, useEditarHabito } from "@/api/mutacoes";
import { EstadoVazio } from "@/componentes/EstadoVazio";
import { Mascote } from "@/componentes/Mascote";
import { VinculosDoHabito } from "@/componentes/VinculosDoHabito";
import type { Habito } from "@/dados/tipos";
import { useDados } from "@/estado/DadosProvider";
import {
  alternarDia,
  dicaDaMeta,
  type ErrosDoHabito,
  type EstadoDoHabito,
  estadoDoHabito,
  FORMAS,
  habitoInicial,
  META_MAXIMA,
  META_MINIMA,
  NOME_MAXIMO,
  pedidoDoHabito,
  validarHabito,
} from "@/formularios/habito";
import { haptico } from "@/lib/haptico";
import { useTema } from "@/tema/TemaProvider";
import { coresHabito, espaco, NOMES_CORES_HABITO, raio, TOQUE_MINIMO } from "@/tema/tokens";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { Card } from "@/ui/Card";
import { DiasDaSemana, Passo, RotuloDeCampo } from "@/ui/Controles";
import { Texto } from "@/ui/Texto";

const NOME_DA_FORMA: Record<string, string> = {
  polvo: "polvo",
  flor: "flor",
  fantasma: "fantasma",
  gota: "gota",
  triangulo: "triângulo",
  quadrado: "quadrado",
};

function fechar() {
  if (router.canGoBack()) router.back();
  else router.replace("/habitos");
}

/** Novo / editar hábito (§3.11), em modal. Com `habitoId`, edita; sem, cria. */
export function FormHabito({ habitoId }: { habitoId?: string }) {
  const { habito } = useDados();
  const existente = habitoId ? habito(habitoId) : undefined;
  if (habitoId && !existente) {
    return (
      <Moldura titulo="Editar hábito">
        <EstadoVazio
          expressao="sonolenta"
          titulo="Hábito não encontrado"
          texto="Ele pode ter sido arquivado."
          acao={{ texto: "Voltar", aoTocar: fechar }}
        />
      </Moldura>
    );
  }
  return <Formulario existente={existente} />;
}

function Moldura({ titulo, children, rodape }: { titulo: string; children: React.ReactNode; rodape?: React.ReactNode }) {
  const { cores } = useTema();
  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: cores.fundo }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: espaco[1], minHeight: 56 }}>
        <BotaoIcone icone={X} rotulo="Fechar" aoTocar={fechar} />
        <Texto variante="secao" accessibilityRole="header" style={{ flex: 1 }}>
          {titulo}
        </Texto>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: espaco.margem, paddingBottom: espaco[6], gap: espaco[3] }}
      >
        {children}
      </ScrollView>
      {rodape ? <View style={{ paddingHorizontal: espaco.margem, paddingVertical: espaco[2] }}>{rodape}</View> : null}
    </SafeAreaView>
  );
}

function Formulario({ existente }: { existente?: Habito }) {
  const { cores } = useTema();
  const criar = useCriarHabito();
  const editar = useEditarHabito();
  const arquivar = useArquivarHabito();
  const [e, setE] = useState<EstadoDoHabito>(() => (existente ? estadoDoHabito(existente) : habitoInicial()));
  const [erros, setErros] = useState<ErrosDoHabito>({});
  const [confirmandoArquivo, setConfirmandoArquivo] = useState(false);
  const salvando = criar.isPending || editar.isPending;

  const mudar = (p: Partial<EstadoDoHabito>) => {
    setE((x) => ({ ...x, ...p }));
    setErros((x) => {
      const novo = { ...x };
      for (const k of Object.keys(p)) delete novo[k as keyof ErrosDoHabito];
      return novo;
    });
  };

  const salvar = async () => {
    const v = validarHabito(e, existente?.meta);
    setErros(v);
    if (Object.keys(v).length > 0) {
      haptico.erro();
      return;
    }
    try {
      if (existente) await editar.mutateAsync({ id: existente.id, pedido: pedidoDoHabito(e) });
      else await criar.mutateAsync(pedidoDoHabito(e));
      haptico.sucesso();
      fechar();
    } catch {
      // toast de erro vem da mutação; o formulário fica como está
    }
  };

  const confirmarArquivo = async () => {
    if (!existente) return;
    try {
      await arquivar.mutateAsync(existente.id);
      router.replace("/habitos");
    } catch {
      setConfirmandoArquivo(false);
    }
  };

  return (
    <Moldura
      titulo={existente ? "Editar hábito" : "Novo hábito"}
      rodape={<Botao texto={existente ? "Salvar" : "Criar hábito"} aoTocar={salvar} carregando={salvando} />}
    >
      <View style={{ alignItems: "center", gap: espaco[2], paddingVertical: espaco[2] }}>
        <Mascote forma={e.forma} cor={e.cor} expressao="feliz" tamanho={88} rotulo="Prévia do mascote" />
        <Texto variante="secao" numberOfLines={1}>
          {e.nome.trim() || "Seu hábito"}
        </Texto>
      </View>

      <Campo
        rotulo="Nome"
        value={e.nome}
        onChangeText={(nome) => mudar({ nome })}
        erro={erros.nome}
        placeholder="Ex.: Inglês"
        autoFocus={!existente}
        maxLength={NOME_MAXIMO}
        returnKeyType="done"
      />

      <RotuloDeCampo>Mascote</RotuloDeCampo>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {FORMAS.map((f) => {
          const sel = e.forma === f;
          return (
            <Pressable
              key={f}
              onPress={() => mudar({ forma: f })}
              accessibilityRole="radio"
              accessibilityLabel={`Forma ${NOME_DA_FORMA[f]}`}
              accessibilityState={{ selected: sel }}
              style={{
                width: TOQUE_MINIMO + 4,
                height: TOQUE_MINIMO + 4,
                borderRadius: raio.sm,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 2,
                borderColor: sel ? cores.acento : "transparent",
                backgroundColor: sel ? cores.acentoSuave : "transparent",
              }}
            >
              <Mascote forma={f} cor={e.cor} tamanho={34} />
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {NOMES_CORES_HABITO.map((c) => {
          const sel = e.cor === c;
          return (
            <Pressable
              key={c}
              onPress={() => mudar({ cor: c })}
              accessibilityRole="radio"
              accessibilityLabel={`Cor ${c}`}
              accessibilityState={{ selected: sel }}
              style={{ width: 40, height: TOQUE_MINIMO, alignItems: "center", justifyContent: "center" }}
            >
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: raio.pill,
                  backgroundColor: coresHabito[c],
                  borderWidth: sel ? 3 : 0,
                  borderColor: cores.texto,
                }}
              />
            </Pressable>
          );
        })}
      </View>

      <RotuloDeCampo>Dias ativos</RotuloDeCampo>
      <DiasDaSemana valor={e.diasAtivos} aoAlternar={(d) => mudar({ diasAtivos: alternarDia(e.diasAtivos, d) })} />
      <Texto variante="legenda" cor={erros.diasAtivos ? "perigo" : "textoTerciario"}>
        {erros.diasAtivos ?? "Os outros dias são folga: não contam para a ofensiva."}
      </Texto>

      <RotuloDeCampo>Meta diária</RotuloDeCampo>
      <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[3] }}>
        <Passo
          rotulo="Meta diária"
          sufixo="pontos"
          valor={e.meta}
          min={META_MINIMA}
          max={META_MAXIMA}
          aoMudar={(meta) => mudar({ meta })}
        />
        <Texto variante="legenda" cor="textoSecundario" style={{ flex: 1 }} accessibilityLiveRegion="polite">
          {dicaDaMeta(e.meta)}
        </Texto>
      </View>

      {/* "Avisar quando a ofensiva estiver em risco" volta quando a API tiver o campo. */}

      {existente ? (
        <>
          <RotuloDeCampo>Vínculos</RotuloDeCampo>
          <Card estilo={{ paddingVertical: espaco[1] }}>
            <VinculosDoHabito habitoId={existente.id} />
          </Card>

          {confirmandoArquivo ? (
            <Card>
              <Texto variante="corpoForte">Arquivar {existente.nome}?</Texto>
              <Texto variante="legenda" cor="textoSecundario" style={{ marginTop: espaco[1] }}>
                Ele sai das listas e da ofensiva geral. O histórico fica guardado.
              </Texto>
              <View style={{ flexDirection: "row", gap: espaco[2], marginTop: espaco[3] }}>
                <View style={{ flex: 1 }}>
                  <Botao texto="Cancelar" variante="secundario" aoTocar={() => setConfirmandoArquivo(false)} />
                </View>
                <View style={{ flex: 1 }}>
                  <Botao
                    texto="Arquivar"
                    variante="secundario"
                    perigo
                    carregando={arquivar.isPending}
                    aoTocar={confirmarArquivo}
                  />
                </View>
              </View>
            </Card>
          ) : (
            <Botao texto="Arquivar hábito" variante="texto" perigo aoTocar={() => setConfirmandoArquivo(true)} />
          )}
        </>
      ) : null}
    </Moldura>
  );
}
