import { useState } from "react";
import { View } from "react-native";

import { useDiaDaAgenda } from "@/api/leituras";
import { useRegistrarNoDia } from "@/api/mutacoes";
import { EstadoVazio } from "@/componentes/EstadoVazio";
import { ItemDoDia } from "@/componentes/ItemDoDia";
import type { DataCivil, EstadoDoDia, Habito, Item, StatusDoItem } from "@/dados/tipos";
import { useDados } from "@/estado/DadosProvider";
import { legendaLonga } from "@/lib/datas";
import { estaResolvido } from "@/logica/resolvido";
import { espaco } from "@/tema/tokens";
import { Card } from "@/ui/Card";
import { EstadoErro, LinhasCarregando } from "@/ui/Estados";
import { Folha } from "@/ui/Folha";
import { Texto } from "@/ui/Texto";

import { FolhaItem } from "./Folhas";

/** "5 itens · 3 resolvidos" ("não fui" também resolve, por isso "resolvidos"). */
export function contagemDoDia(itens: readonly Item[]): string | null {
  if (itens.length === 0) return null;
  const r = itens.filter((i) => estaResolvido(i.status)).length;
  return `${itens.length} ${itens.length === 1 ? "item" : "itens"} · ${r} ${r === 1 ? "resolvido" : "resolvidos"}`;
}

/** Ordem da Agenda (§3.3): dia inteiro, depois por hora, depois sem horário. */
export function ordenarDoDia(itens: readonly Item[]): Item[] {
  const peso = (i: Item) => (i.diaInteiro ? -1 : (i.inicio ?? 24 * 60));
  return [...itens].sort((a, b) => peso(a) - peso(b));
}

export function vinculosExibidos(item: Item, habitos: readonly Habito[]) {
  return item.vinculos.flatMap((v) => {
    const h = habitos.find((x) => x.id === v.habitoId);
    return h ? [{ habito: h, dificuldade: v.dificuldade }] : [];
  });
}

/**
 * Os itens de um dia que não é hoje (`GET /agenda/day`), com o registro editável: passado
 * para resolver (concluída, fui, não fui), futuro só para abrir. Hoje usa os dados do
 * DadosProvider, que já têm o otimista de Hoje.
 */
export function ListaDoDia({ data, comCabecalho = false }: { data: DataCivil; comCabecalho?: boolean }) {
  const { dados } = useDados();
  const consulta = useDiaDaAgenda(data);
  const registrar = useRegistrarNoDia(data);
  const [aberto, setAberto] = useState<string | null>(null);
  const futuro = data > dados.hoje;
  const semRegistro = (i: Item): StatusDoItem => (futuro ? "pendente" : i.tipo === "evento" ? "semRegistro" : "faltou");

  if (consulta.isPending) return <LinhasCarregando />;
  if (consulta.isError) return <EstadoErro aoTentar={() => void consulta.refetch()} />;

  const itens = ordenarDoDia(consulta.data.itens);
  const contagem = contagemDoDia(itens);
  const mudar = (item: Item, status: StatusDoItem) => {
    if (status !== item.status) registrar.mutate({ item, status });
  };
  const item = itens.find((i) => i.chave === aberto) ?? null;

  return (
    <View style={{ gap: espaco[2] }}>
      {comCabecalho && contagem ? (
        <Texto variante="legenda" cor="textoSecundario" numerico>
          {contagem}
        </Texto>
      ) : null}
      {itens.length === 0 ? (
        <EstadoVazio expressao="sonolenta" titulo={futuro ? "Nada neste dia" : "Nada planejado neste dia"} />
      ) : (
        <Card estilo={{ paddingVertical: espaco[1], paddingHorizontal: 0 }}>
          {itens.map((i) => (
            <ItemDoDia
              key={i.chave}
              tipo={i.tipo}
              titulo={i.titulo}
              inicio={i.inicio}
              fim={i.fim}
              diaInteiro={i.diaInteiro}
              status={i.status}
              vinculos={vinculosExibidos(i, dados.habitos)}
              serie={i.serie}
              criadoPorIA={i.criadoPorIA}
              lembrete={i.lembrete != null}
              checkInHabilitado={!futuro}
              aoConcluir={futuro ? undefined : () => mudar(i, i.status === "concluida" ? semRegistro(i) : "concluida")}
              aoCheckIn={(v) => mudar(i, v ?? semRegistro(i))}
              aoTocar={() => setAberto(i.chave)}
            />
          ))}
        </Card>
      )}
      <FolhaItem
        item={item}
        hoje={dados.hoje}
        aoMudarStatus={(s) => item && mudar(item, s === "pendente" ? semRegistro(item) : s)}
        aoFechar={() => setAberto(null)}
      />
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

/**
 * Folha Dia (§3.10): a data, o estado do dia (quando aberta de um calendário de ofensiva,
 * com os pontos do hábito) e os itens do dia com o registro editável.
 */
export function FolhaDia({
  dia,
  aoFechar,
}: {
  dia: { data: DataCivil; estado?: EstadoDoDia; pontos?: number; meta?: number } | null;
  aoFechar: () => void;
}) {
  const pontos = dia?.pontos !== undefined && dia.meta ? ` · ${dia.pontos}/${dia.meta}` : "";
  return (
    <Folha visivel={!!dia} alta aoFechar={aoFechar} titulo={dia ? legendaLonga(dia.data) : undefined}>
      {dia?.estado ? (
        <Texto variante="corpoForte">
          {TEXTO_ESTADO[dia.estado]}
          {pontos}
        </Texto>
      ) : null}
      {dia ? <ListaDoDia data={dia.data} comCabecalho /> : null}
    </Folha>
  );
}
