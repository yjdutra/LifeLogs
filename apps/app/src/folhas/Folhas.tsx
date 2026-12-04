import { Bell, Repeat } from "lucide-react-native";
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";

import { dificuldadeParaApi, type Escopo } from "@/api/contrato";
import { useEditarItem, useExcluirItem } from "@/api/mutacoes";
import { DificuldadeChip } from "@/componentes/DificuldadeChip";
import { Mascote } from "@/componentes/Mascote";
import { SeloIA } from "@/componentes/SeloIA";
import { StatusDoDia } from "@/componentes/StatusDoDia";
import type { DataCivil, Habito, Item, StatusDoItem } from "@/dados/tipos";
import { useConexao } from "@/estado/Conexao";
import { useDados } from "@/estado/DadosProvider";
import { resumoDaRegra } from "@/formularios/repeticao";
import { hora, legendaCurta } from "@/lib/datas";
import { NIVEIS } from "@/logica/dificuldade";
import { textoDoLembrete } from "@/logica/lembrete";
import { useTema } from "@/tema/TemaProvider";
import { espaco, raio, TOQUE_MINIMO } from "@/tema/tokens";
import { Botao } from "@/ui/Botao";
import { Card } from "@/ui/Card";
import { Folha } from "@/ui/Folha";
import { Texto } from "@/ui/Texto";

import { FolhaData, FolhaFormulario } from "./FormularioItem";

/**
 * Folhas da agenda: Item, Registro avulso, descrição do avulso e Escopo. O Formulário do
 * item mora em FormularioItem.tsx; a folha Dia, em DiaDaAgenda.tsx.
 */

export { FolhaFormulario };

/** Folha Item (§3.10): detalhe, o botão primário grande e as ações da ocorrência. */
export function FolhaItem({
  item,
  hoje,
  aoMudarStatus,
  aoFechar,
}: {
  item: Item | null;
  /** Padrão: o hoje dos dados. */
  hoje?: DataCivil;
  aoMudarStatus: (status: StatusDoItem) => void;
  aoFechar: () => void;
}) {
  if (!item) return <Folha visivel={false} aoFechar={aoFechar}>{null}</Folha>;
  return <FolhaItemAberta key={item.chave} item={item} hoje={hoje} aoMudarStatus={aoMudarStatus} aoFechar={aoFechar} />;
}

type ModoDoItem = null | "editar" | "mover" | "escopoExcluir" | "confirmarExclusao";

function FolhaItemAberta({
  item,
  hoje,
  aoMudarStatus,
  aoFechar,
}: {
  item: Item;
  hoje?: DataCivil;
  aoMudarStatus: (status: StatusDoItem) => void;
  aoFechar: () => void;
}) {
  const { dados, habito } = useDados();
  const { cores } = useTema();
  const [modo, setModo] = useState<ModoDoItem>(null);
  const editar = useEditarItem();
  const excluir = useExcluirItem();
  const offline = !!useConexao()?.offline;
  const diaDeHoje = hoje ?? dados.hoje;

  if (modo === "editar") return <FolhaFormulario visivel item={item} aoFechar={aoFechar} />;

  const links = item.vinculos.map((v) => ({ habitId: v.habitoId, difficulty: dificuldadeParaApi(v.dificuldade) }));
  const naOcorrencia = item.serie ? { scope: "this" as const, occurrenceDate: item.dataOriginal } : {};
  const fecharDepois = (p: Promise<unknown>) =>
    p.then(aoFechar, () => setModo(null)); // erro: o toast vem da mutação; a folha fica
  const mover = (data: DataCivil) =>
    fecharDepois(editar.mutateAsync({ id: item.id, edicao: { pedido: { ...naOcorrencia, date: data }, links } }));
  const converter = () =>
    fecharDepois(
      editar.mutateAsync({
        id: item.id,
        edicao: { pedido: {}, links, converterPara: item.tipo === "evento" ? "activity" : "event" },
      }),
    );
  const apagar = (escopo: Escopo) =>
    fecharDepois(excluir.mutateAsync({ id: item.id, escopo, dataOriginal: item.serie ? item.dataOriginal : undefined }));

  const dia = item.data === diaDeHoje ? "Hoje" : legendaCurta(item.data);
  const quando = item.diaInteiro
    ? `${dia} · dia inteiro`
    : item.inicio === undefined
      ? `${dia} · sem horário`
      : `${dia} · ${hora(item.inicio)}${item.fim !== undefined ? `–${hora(item.fim)}` : ""}`;
  const futuro = item.data > diaDeHoje;
  const dicaFuturo = futuro ? "Ainda não chegou" : undefined;
  const ocupado = editar.isPending || excluir.isPending;
  const outro = item.tipo === "evento" ? "atividade" : "evento";

  return (
    <Folha visivel aoFechar={aoFechar} titulo={item.titulo}>
      <View style={{ flexDirection: "row", gap: espaco[2], alignItems: "center", flexWrap: "wrap" }}>
        <Chip texto={item.tipo === "evento" ? "Evento" : "Atividade"} />
        <Texto variante="legenda" cor="textoSecundario">
          {quando}
        </Texto>
        {item.serie ? <Repeat size={14} color={cores.textoSecundario} strokeWidth={2} /> : null}
      </View>
      {item.regra ? (
        <Texto variante="legenda" cor="textoSecundario">
          {resumoDaRegra(item.regra)}
        </Texto>
      ) : null}
      {item.lembrete != null && item.inicio !== undefined ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[1] }}>
          <Bell size={14} color={cores.textoSecundario} strokeWidth={2} />
          <Texto variante="legenda" cor="textoSecundario">
            {textoDoLembrete(item.lembrete)}
          </Texto>
        </View>
      ) : null}
      {item.descricao ? <Texto cor="textoSecundario">{item.descricao}</Texto> : null}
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
      {item.criadoPorIA ? <SeloIA compacto={false} agente="Organizador pessoal" /> : null}
      <StatusDoDia status={item.status} tipo={item.tipo} />
      {item.tipo === "atividade" ? (
        <Botao
          texto={item.status === "concluida" ? "Desfazer" : "Concluir"}
          variante={item.status === "concluida" ? "secundario" : "primario"}
          desabilitado={futuro}
          dica={dicaFuturo}
          aoTocar={() => {
            aoMudarStatus(item.status === "concluida" ? "pendente" : "concluida");
            aoFechar();
          }}
        />
      ) : (
        <View style={{ flexDirection: "row", gap: espaco[2] }}>
          <View style={{ flex: 1 }}>
            <Botao
              texto="Fui"
              desabilitado={futuro}
              dica={dicaFuturo}
              aoTocar={() => {
                aoMudarStatus(item.status === "fui" ? "pendente" : "fui");
                aoFechar();
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Botao
              texto="Não fui"
              variante="secundario"
              desabilitado={futuro}
              dica={dicaFuturo}
              aoTocar={() => {
                aoMudarStatus(item.status === "naoFui" ? "pendente" : "naoFui");
                aoFechar();
              }}
            />
          </View>
        </View>
      )}
      {modo === "confirmarExclusao" ? (
        <Card>
          <Texto variante="corpoForte">Excluir {item.titulo}?</Texto>
          <Texto variante="legenda" cor="textoSecundario" style={{ marginTop: espaco[1] }}>
            Os pontos já ganhos ficam no histórico.
          </Texto>
          <View style={{ flexDirection: "row", gap: espaco[2], marginTop: espaco[3] }}>
            <View style={{ flex: 1 }}>
              <Botao texto="Cancelar" variante="secundario" aoTocar={() => setModo(null)} />
            </View>
            <View style={{ flex: 1 }}>
              <Botao texto="Excluir" perigo carregando={excluir.isPending} aoTocar={() => void apagar("all")} />
            </View>
          </View>
        </Card>
      ) : (
        <View style={{ gap: 0 }}>
          <Botao texto="Editar" variante="texto" desabilitado={ocupado} aoTocar={() => setModo("editar")} />
          <Botao texto="Mover para outro dia" variante="texto" desabilitado={ocupado} aoTocar={() => setModo("mover")} />
          {item.serie ? (
            <Botao
              texto="Cancelar esta ocorrência"
              variante="texto"
              desabilitado={ocupado}
              aoTocar={() => void apagar("this")}
            />
          ) : null}
          <Botao
            texto={`Converter em ${outro}${item.serie ? " (a série toda)" : ""}`}
            variante="texto"
            desabilitado={ocupado}
            carregando={editar.isPending && modo === null}
            aoTocar={() => void converter()}
          />
          <Botao
            texto="Excluir"
            variante="texto"
            perigo
            desabilitado={ocupado || (item.serie && offline)}
            dica={item.serie && offline ? "Conecte-se para excluir a série" : undefined}
            aoTocar={() => setModo(item.serie ? "escopoExcluir" : "confirmarExclusao")}
          />
        </View>
      )}
      <FolhaData
        visivel={modo === "mover"}
        titulo="Mover para"
        hoje={diaDeHoje}
        valor={item.data}
        aoEscolher={(d) => {
          if (d === item.data) setModo(null);
          else void mover(d);
        }}
        aoFechar={() => setModo(null)}
      />
      <FolhaEscopo
        visivel={modo === "escopoExcluir"}
        excluir
        carregando={excluir.isPending}
        aoConfirmar={(escopo) => void apagar(escopo)}
        aoFechar={() => setModo(null)}
      />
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
      <Botao texto="Salvar" aoTocar={() => aoSalvar(texto)} />
    </>
  );
}

/** Folha Escopo da série (§3.10). Precisa de conexão. */
export function FolhaEscopo({
  visivel,
  excluir,
  aoFechar,
  aoConfirmar,
  carregando,
}: {
  visivel: boolean;
  excluir?: boolean;
  aoFechar: () => void;
  aoConfirmar?: (escopo: Escopo) => void;
  carregando?: boolean;
}) {
  const { cores } = useTema();
  const offline = !!useConexao()?.offline;
  const [escolha, setEscolha] = useState<Escopo>("this");
  const opcoes = [
    { id: "this" as const, titulo: "Só esta", texto: "" },
    { id: "following" as const, titulo: "Esta e as seguintes", texto: "" },
    {
      id: "all" as const,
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
          accessibilityLabel={o.titulo}
          accessibilityHint={o.texto || undefined}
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
      <Botao
        texto={excluir ? "Excluir" : "Confirmar"}
        perigo={excluir}
        carregando={carregando}
        desabilitado={!aoConfirmar || offline}
        dica={offline ? "Conecte-se para mudar a série" : undefined}
        aoTocar={aoConfirmar ? () => aoConfirmar(escolha) : undefined}
      />
      <Botao texto="Cancelar" variante="texto" aoTocar={aoFechar} />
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
