import { Repeat } from "lucide-react-native";
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";

import { DificuldadeChip } from "@/componentes/DificuldadeChip";
import { Mascote } from "@/componentes/Mascote";
import { SeloIA } from "@/componentes/SeloIA";
import { StatusDoDia } from "@/componentes/StatusDoDia";
import type { DataCivil, EstadoDoDia, Habito } from "@/dados/tipos";
import { useDados } from "@/estado/DadosProvider";
import { hora, legendaLonga } from "@/lib/datas";
import { NIVEIS } from "@/logica/dificuldade";
import { useTema } from "@/tema/TemaProvider";
import { espaco, raio, TOQUE_MINIMO } from "@/tema/tokens";
import { Botao } from "@/ui/Botao";
import { Folha } from "@/ui/Folha";
import { Texto } from "@/ui/Texto";

/**
 * Folhas desta entrega. Item e Registro avulso funcionam (estado local); Dia, Escopo e
 * Formulário são só estrutura, à espera da API.
 */

const EM_BREVE = "Disponível quando o app falar com a API";

/** Folha Item (§3.10): detalhe e o botão primário grande. */
export function FolhaItem({ itemId, aoFechar }: { itemId: string | null; aoFechar: () => void }) {
  const { dados, habito, definirStatus } = useDados();
  const { cores } = useTema();
  const item = dados.itens.find((i) => i.id === itemId);
  if (!item) return <Folha visivel={false} aoFechar={aoFechar}>{null}</Folha>;
  const quando =
    item.inicio === undefined
      ? "Hoje · sem horário"
      : `Hoje · ${hora(item.inicio)}${item.fim !== undefined ? `–${hora(item.fim)}` : ""}`;
  return (
    <Folha visivel aoFechar={aoFechar} titulo={item.titulo}>
      <View style={{ flexDirection: "row", gap: espaco[2], alignItems: "center", flexWrap: "wrap" }}>
        <Chip texto={item.tipo === "evento" ? "Evento" : "Atividade"} />
        <Texto variante="legenda" cor="textoSecundario">
          {quando}
        </Texto>
        {item.serie ? <Repeat size={14} color={cores.textoSecundario} strokeWidth={2} /> : null}
      </View>
      {item.vinculos.map((v) => {
        const h = habito(v.habitoId);
        if (!h) return null;
        return (
          <View key={v.habitoId} style={{ flexDirection: "row", alignItems: "center", gap: espaco[2] }}>
            <Mascote forma={h.mascote.forma} cor={h.mascote.cor} tamanho={24} />
            <Texto style={{ flex: 1 }}>{h.nome}</Texto>
            <DificuldadeChip nivel={v.dificuldade} />
          </View>
        );
      })}
      {item.criadoPorIA ? <SeloIA compacto={false} agente="Organizador pessoal" quando="2 dez." /> : null}
      <StatusDoDia status={item.status} tipo={item.tipo} />
      {item.tipo === "atividade" ? (
        <Botao
          texto={item.status === "concluida" ? "Desfazer" : "Concluir"}
          variante={item.status === "concluida" ? "secundario" : "primario"}
          aoTocar={() => {
            definirStatus(item.id, item.status === "concluida" ? "pendente" : "concluida");
            aoFechar();
          }}
        />
      ) : (
        <View style={{ flexDirection: "row", gap: espaco[2] }}>
          <View style={{ flex: 1 }}>
            <Botao
              texto="Fui"
              aoTocar={() => {
                definirStatus(item.id, item.status === "fui" ? "pendente" : "fui");
                aoFechar();
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Botao
              texto="Não fui"
              variante="secundario"
              aoTocar={() => {
                definirStatus(item.id, item.status === "naoFui" ? "pendente" : "naoFui");
                aoFechar();
              }}
            />
          </View>
        </View>
      )}
      <View style={{ gap: 0 }}>
        {["Editar", "Mover para outro dia", "Cancelar esta ocorrência", "Converter", "Excluir"].map((a) => (
          <Botao key={a} texto={a} variante="texto" desabilitado dica={EM_BREVE} />
        ))}
      </View>
    </Folha>
  );
}

/** Registro avulso: três botões de 1 toque (+1 · +2 · +3). */
export function FolhaAvulso({ habito, aoFechar }: { habito: Habito | null; aoFechar: () => void }) {
  const { registrarAvulso } = useDados();
  return (
    <Folha visivel={!!habito} aoFechar={aoFechar} titulo={habito ? `Registrar em ${habito.nome}` : undefined}>
      <Texto variante="legenda" cor="textoSecundario">
        Algo que você fez fora da agenda. Cada toque registra na hora.
      </Texto>
      <BotoesAvulso
        aoRegistrar={(n) => {
          if (habito) registrarAvulso(habito.id, n);
          aoFechar();
        }}
      />
    </Folha>
  );
}

export function BotoesAvulso({ aoRegistrar }: { aoRegistrar: (n: (typeof NIVEIS)[number]) => void }) {
  return (
    <View style={{ flexDirection: "row", gap: espaco[2] }}>
      {NIVEIS.map((n) => (
        <DificuldadeChip key={n} nivel={n} modo="registrar" aoTocar={() => aoRegistrar(n)} />
      ))}
    </View>
  );
}

const TEXTO_ESTADO: Record<EstadoDoDia, string> = {
  metaBatida: "Meta batida",
  ofensivaMantida: "Ofensiva mantida",
  pendente: "Hoje, ainda sem registro",
  nada: "Nada registrado",
  inativo: "Folga",
  antesDoInicio: "Antes do início do hábito",
  futuro: "Ainda não chegou",
};

/** Folha Dia (estrutura): data e estado. A lista de itens do dia virá da API. */
export function FolhaDia({
  dia,
  aoFechar,
}: {
  dia: { data: DataCivil; estado: EstadoDoDia } | null;
  aoFechar: () => void;
}) {
  return (
    <Folha visivel={!!dia} aoFechar={aoFechar} titulo={dia ? legendaLonga(dia.data) : undefined}>
      {dia ? <Texto variante="corpoForte">{TEXTO_ESTADO[dia.estado]}</Texto> : null}
      <Texto cor="textoSecundario">
        Os itens do dia, com status editável e pontos, aparecem aqui quando o app falar com a API.
      </Texto>
    </Folha>
  );
}

/**
 * "Adicionar descrição" do registro avulso (§3.5): um campo de uma linha, ex.: "corri 30 min".
 * Abre pelo snackbar do avulso; fica montada na raiz do app.
 */
export function FolhaDescricaoAvulso() {
  const { avulsoParaDescrever: a, descreverAvulso, fecharDescricao } = useDados();
  return (
    <Folha visivel={!!a} aoFechar={fecharDescricao} titulo={a ? `+${a.pontos} em ${a.habitoNome}` : undefined}>
      {a ? <CampoDescricao key={a.id} inicial={a.descricao ?? ""} aoSalvar={descreverAvulso} /> : null}
    </Folha>
  );
}

function CampoDescricao({ inicial, aoSalvar }: { inicial: string; aoSalvar: (texto: string) => void }) {
  const { cores } = useTema();
  const [texto, setTexto] = useState(inicial);
  return (
    <>
      <TextInput
        value={texto}
        onChangeText={setTexto}
        onSubmitEditing={() => aoSalvar(texto)}
        placeholder="Ex.: corri 30 min"
        placeholderTextColor={cores.textoTerciario}
        accessibilityLabel="Descrição"
        autoFocus
        returnKeyType="done"
        maxLength={120}
        style={{
          minHeight: TOQUE_MINIMO,
          borderRadius: raio.sm,
          borderWidth: 1,
          borderColor: cores.borda,
          paddingHorizontal: espaco[3],
          color: cores.texto,
          fontSize: 15,
        }}
      />
      <Texto variante="legenda" cor="textoSecundario">
        A descrição fica no aparelho até o app falar com a API.
      </Texto>
      <Botao texto="Salvar" aoTocar={() => aoSalvar(texto)} />
    </>
  );
}

/** Folha Escopo da série (estrutura, §3.10). */
export function FolhaEscopo({
  visivel,
  excluir,
  aoFechar,
}: {
  visivel: boolean;
  excluir?: boolean;
  aoFechar: () => void;
}) {
  const { cores } = useTema();
  const [escolha, setEscolha] = useState<"so" | "seguintes" | "todas">("so");
  const opcoes = [
    { id: "so" as const, titulo: "Só esta", texto: "" },
    { id: "seguintes" as const, titulo: "Esta e as seguintes", texto: "" },
    {
      id: "todas" as const,
      titulo: "Todas",
      texto: "Horário e dias mudam só de hoje em diante; o passado fica como estava.",
    },
  ];
  return (
    <Folha visivel={visivel} aoFechar={aoFechar} titulo={excluir ? "Excluir:" : "Aplicar a:"}>
      {opcoes.map((o) => (
        <Pressable
          key={o.id}
          onPress={() => setEscolha(o.id)}
          accessibilityRole="radio"
          accessibilityState={{ selected: escolha === o.id }}
          style={{
            minHeight: TOQUE_MINIMO + 8,
            borderRadius: raio.sm,
            borderWidth: 1.5,
            borderColor: escolha === o.id ? (excluir ? cores.perigo : cores.acento) : cores.borda,
            padding: espaco[3],
            justifyContent: "center",
          }}
        >
          <Texto variante="corpoForte" cor={excluir ? "perigo" : "texto"}>
            {o.titulo}
          </Texto>
          {o.texto ? (
            <Texto variante="legenda" cor="textoSecundario">
              {o.texto}
            </Texto>
          ) : null}
        </Pressable>
      ))}
      <Botao texto="Confirmar" desabilitado dica={EM_BREVE} />
      <Botao texto="Cancelar" variante="texto" aoTocar={aoFechar} />
    </Folha>
  );
}

/** Formulário do item (estrutura): segmentado e título. Criar depende da API. */
export function FolhaFormulario({
  visivel,
  tipoInicial = "atividade",
  aoFechar,
}: {
  visivel: boolean;
  tipoInicial?: "atividade" | "evento" | "avulso";
  aoFechar: () => void;
}) {
  const { cores } = useTema();
  const [tipo, setTipo] = useState(tipoInicial);
  const [titulo, setTitulo] = useState("");
  const tipos = [
    { id: "atividade" as const, texto: "Atividade" },
    { id: "evento" as const, texto: "Evento" },
    { id: "avulso" as const, texto: "Avulso" },
  ];
  return (
    <Folha visivel={visivel} aoFechar={aoFechar} titulo="Novo">
      <View style={{ flexDirection: "row", backgroundColor: cores.chipFundo, borderRadius: raio.sm, padding: 3 }}>
        {tipos.map((t) => (
          <Pressable
            key={t.id}
            onPress={() => setTipo(t.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tipo === t.id }}
            style={{
              flex: 1,
              minHeight: TOQUE_MINIMO,
              borderRadius: raio.sm - 2,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: tipo === t.id ? cores.superficieElevada : "transparent",
            }}
          >
            <Texto variante="legenda" peso={600} cor={tipo === t.id ? "texto" : "textoSecundario"}>
              {t.texto}
            </Texto>
          </Pressable>
        ))}
      </View>
      <TextInput
        value={titulo}
        onChangeText={setTitulo}
        placeholder="Título"
        placeholderTextColor={cores.textoTerciario}
        accessibilityLabel="Título"
        style={{
          minHeight: TOQUE_MINIMO,
          borderRadius: raio.sm,
          borderWidth: 1,
          borderColor: cores.borda,
          paddingHorizontal: espaco[3],
          color: cores.texto,
          fontSize: 15,
        }}
      />
      <Texto variante="legenda" cor="textoTerciario">
        Quando, repetição, hábitos e aviso entram com a API.
      </Texto>
      <Botao texto="Criar" desabilitado dica={EM_BREVE} />
    </Folha>
  );
}

function Chip({ texto }: { texto: string }) {
  const { cores } = useTema();
  return (
    <View style={{ backgroundColor: cores.chipFundo, borderRadius: raio.xs, paddingHorizontal: espaco[2], paddingVertical: 3 }}>
      <Texto variante="micro" cor={cores.chipTexto}>
        {texto}
      </Texto>
    </View>
  );
}
