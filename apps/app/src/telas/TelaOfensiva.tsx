import { router } from "expo-router";
import { Check, ChevronLeft, ChevronRight, Flame, Moon, Pencil } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { useCalendario } from "@/api/leituras";
import { BarraMeta } from "@/componentes/BarraMeta";
import { CalendarioOfensiva } from "@/componentes/CalendarioOfensiva";
import { CardIncentivo } from "@/componentes/CardIncentivo";
import { Chama } from "@/componentes/Chama";
import { ContadorMes } from "@/componentes/ContadorMes";
import { EstadoMotivacional } from "@/componentes/EstadoMotivacional";
import { EstadoVazio } from "@/componentes/EstadoVazio";
import { entradaMotivacao, HabitoLinha } from "@/componentes/Habitos";
import { Mascote } from "@/componentes/Mascote";
import { VinculosDoHabito } from "@/componentes/VinculosDoHabito";
import type { DataCivil, DiaDoHistorico, EstadoDoDia, Habito, OfensivaResumo } from "@/dados/tipos";
import { useDados } from "@/estado/DadosProvider";
import { calendarioComHoje } from "@/estado/otimista";
import { FolhaDia } from "@/folhas/DiaDaAgenda";
import { BotoesAvulso } from "@/folhas/Folhas";
import { diasAtivosEmLetras, indiceNaSemana, mesDe, somarMeses, tituloDoMes } from "@/lib/datas";
import { motivacaoDoHabito } from "@/logica/motivacional";
import { useTema } from "@/tema/TemaProvider";
import { espaco } from "@/tema/tokens";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Card } from "@/ui/Card";
import { EstadoErro, LinhasCarregando } from "@/ui/Estados";
import { Pulsar } from "@/ui/movimento";
import { Secao, Tela } from "@/ui/Tela";
import { Texto } from "@/ui/Texto";

/**
 * Tela de ofensiva, cópia adaptada da do Duolingo (§3.5). O mesmo componente atende o
 * escopo `habito` (tela Hábito) e o `geral` (Ofensiva geral, §3.6).
 */
export type TelaOfensivaProps = { escopo: "geral" } | { escopo: "habito"; habitoId: string };

/** Quantos meses para trás as setas deixam ir. */
const MESES_ATRAS = 12;

export function TelaOfensiva(props: TelaOfensivaProps) {
  const { dados, habito: buscar } = useDados();
  const habito = props.escopo === "habito" ? buscar(props.habitoId) : undefined;

  if (props.escopo === "habito" && !habito) {
    return (
      <Tela voltar titulo="Hábito">
        <EstadoVazio
          expressao="sonolenta"
          titulo="Hábito não encontrado"
          texto="Ele pode ter sido arquivado."
          acao={{ texto: "Ir para Hábitos", aoTocar: () => router.replace("/habitos") }}
        />
      </Tela>
    );
  }

  const fonte = habito ?? dados.geral;
  return (
    <Conteudo
      hoje={dados.hoje}
      habito={habito}
      ofensiva={fonte.ofensiva}
      estadoHoje={fonte.semana.estados[indiceNaSemana(dados.hoje)]}
      folga={
        habito
          ? habito.folgaHoje && !habito.ofensiva.mantidaHoje
          : // conta sem hábitos não está "de folga": não há o que manter
            dados.geral.resumo.todosDeFolga
      }
      habitosDoDia={habito ? null : dados.habitos}
    />
  );
}

function Conteudo({
  hoje,
  habito,
  ofensiva,
  estadoHoje,
  folga,
  habitosDoDia,
}: {
  hoje: DataCivil;
  habito: Habito | undefined;
  /** A ofensiva atual com o otimista de hoje (DadosProvider). */
  ofensiva: OfensivaResumo;
  estadoHoje: EstadoDoDia | undefined;
  folga: boolean;
  habitosDoDia: Habito[] | null;
}) {
  const { cores } = useTema();
  const { registrarAvulso } = useDados();
  const mesAtual = mesDe(hoje);
  const [mes, setMes] = useState(mesAtual);
  const [diaAberto, setDiaAberto] = useState<DiaDoHistorico | null>(null);
  const consulta = useCalendario(habito?.id ?? null, mes);
  // O calendário vem do servidor; o dia de hoje e a ofensiva atual levam o otimista.
  const calendario = consulta.data ? calendarioComHoje(consulta.data, hoje, ofensiva, estadoHoje) : undefined;
  const doMes = calendario?.mes === mes ? calendario : undefined;
  const recordes = calendario?.recordes;
  const mantida = ofensiva.mantidaHoje;
  const recorde = calendario?.ofensiva.recorde ?? ofensiva.recorde;

  const incentivo: readonly [string, string, string] = folga
    ? ["Hoje é folga. ", "A ofensiva não quebra.", ""]
    : ofensiva.dias === 0 && !mantida
      ? ["Conclua ", "1 item", " hoje para começar uma ofensiva"]
      : mantida
        ? ["Mantenha sua ", "ofensiva perfeita", " batendo a meta todo dia"]
        : ["Conclua ", "1 item", " hoje para manter sua ofensiva"];

  return (
    <Tela
      voltar
      tituloCustom={
        habito ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[2] }}>
            <Mascote forma={habito.mascote.forma} cor={habito.mascote.cor} tamanho={24} />
            <Texto variante="secao" accessibilityRole="header">
              {habito.nome}
            </Texto>
          </View>
        ) : (
          <Texto variante="secao" accessibilityRole="header">
            Ofensiva geral
          </Texto>
        )
      }
      direita={
        habito ? (
          <BotaoIcone icone={Pencil} rotulo="Editar hábito" aoTocar={() => router.push(`/habito/editar/${habito.id}`)} />
        ) : null
      }
    >
      {/* Hero */}
      <View
        style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: espaco[2] }}
        accessible
        accessibilityLabel={`${ofensiva.dias} ${ofensiva.dias === 1 ? "dia" : "dias"} de ofensiva${mantida ? ", mantida hoje" : ""}`}
      >
        <View>
          <Texto variante="numeroGigante" cor={mantida || ofensiva.dias > 0 ? "fogo" : "textoTerciario"} numerico>
            {ofensiva.dias}
          </Texto>
          <Texto variante="secao" peso={700} cor={mantida || ofensiva.dias > 0 ? "fogo" : "textoTerciario"}>
            {ofensiva.dias === 1 ? "dia de ofensiva!" : "dias de ofensiva!"}
          </Texto>
        </View>
        <Pulsar gatilho={mantida}>
          <Chama estado={!mantida ? "apagada" : recorde ? "recorde" : "acesa"} tamanho={96} />
        </Pulsar>
      </View>

      <CardIncentivo
        icone={folga ? <Moon size={28} color={cores.textoSecundario} /> : <Chama estado={mantida ? "acesa" : "apagada"} tamanho={32} />}
        texto={incentivo}
        tom={folga ? "acento" : "fogo"}
      />

      {/* Meta de hoje (hábito) ou o progresso de cada hábito (geral) */}
      {habito ? (
        <Card>
          <View style={{ gap: espaco[3] }}>
            <Texto variante="secao">Meta de hoje</Texto>
            <EstadoMotivacional
              mascote={habito.mascote}
              motivacao={motivacaoDoHabito(entradaMotivacao(habito))}
            />
            <BarraMeta
              pontos={habito.pontosHoje}
              meta={habito.meta}
              cor={habito.mascote.cor}
              mantida={habito.ofensiva.mantidaHoje}
              metaBatida={habito.bateuMeta}
            />
            <BotoesAvulso aoRegistrar={(n) => registrarAvulso(habito.id, n)} />
          </View>
        </Card>
      ) : habitosDoDia ? (
        <Card>
          <View style={{ gap: espaco[1] }}>
            <Texto variante="secao">Hoje</Texto>
            {habitosDoDia.map((h) => (
              <HabitoLinha key={h.id} habito={h} aoTocar={() => router.push(`/habito/${h.id}`)} />
            ))}
          </View>
        </Card>
      ) : null}

      {/* Mês */}
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: espaco[3] }}>
        <Texto variante="titulo" style={{ flex: 1 }}>
          {tituloDoMes(mes)}
        </Texto>
        <BotaoIcone
          icone={ChevronLeft}
          rotulo="Mês anterior"
          aoTocar={() => setMes((m) => somarMeses(m, -1))}
          desabilitado={mes <= somarMeses(mesAtual, -MESES_ATRAS)}
          cor={cores.textoSecundario}
        />
        <BotaoIcone
          icone={ChevronRight}
          rotulo="Próximo mês"
          aoTocar={() => setMes((m) => somarMeses(m, 1))}
          desabilitado={mes >= mesAtual}
          cor={cores.textoSecundario}
        />
      </View>

      <View style={{ flexDirection: "row", gap: espaco[3] }}>
        <ContadorMes
          icone={Check}
          corIcone="fogo"
          valor={doMes?.diasComMeta ?? 0}
          rotulo="Dias com meta"
          selo={doMes?.recordeDoMes ? "Recorde" : undefined}
        />
        <ContadorMes icone={Flame} corIcone="fogo" valor={doMes?.diasMantidos ?? 0} rotulo="Dias mantidos" />
      </View>

      <Card>
        {doMes ? (
          <CalendarioOfensiva
            mes={mes}
            dias={doMes.dias}
            hoje={hoje}
            aoTocarDia={(data) => {
              const d = doMes.dias.find((x) => x.data === data);
              if (d && d.data <= hoje) setDiaAberto(d);
            }}
          />
        ) : consulta.isError ? (
          <EstadoErro aoTentar={() => void consulta.refetch()} />
        ) : (
          <LinhasCarregando quantas={5} />
        )}
      </Card>

      {/* Recordes */}
      <Secao titulo="Recordes" />
      <Card>
        <View style={{ gap: espaco[2] }}>
          <LinhaRecorde
            rotulo="Maior ofensiva"
            valor={recordes ? `${recordes.maiorOfensiva} ${recordes.maiorOfensiva === 1 ? "dia" : "dias"}` : "—"}
          />
          <LinhaRecorde
            rotulo="Melhor semana"
            valor={
              recordes?.melhorSemana
                ? `${recordes.melhorSemana.diasComMeta} de ${recordes.melhorSemana.diasAtivos}`
                : "—"
            }
          />
        </View>
      </Card>

      {habito ? (
        <>
          <Secao titulo="O que conta para este hábito" />
          <Card>
            <VinculosDoHabito habitoId={habito.id} />
          </Card>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Texto cor="textoSecundario">Dias ativos: {diasAtivosEmLetras(habito.diasAtivos)}</Texto>
            <Botao texto="Editar" variante="texto" aoTocar={() => router.push(`/habito/editar/${habito.id}`)} />
          </View>
        </>
      ) : null}

      <FolhaDia
        dia={diaAberto ? { ...diaAberto, meta: habito?.meta } : null}
        aoFechar={() => setDiaAberto(null)}
      />
    </Tela>
  );
}

function LinhaRecorde({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <Texto cor="textoSecundario">{rotulo}</Texto>
      <Texto variante="corpoForte" numerico>
        {valor}
      </Texto>
    </View>
  );
}
