import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { Check, ChevronDown, ChevronRight, Flame, Moon, Settings, Trophy } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { AnelDoDia } from "@/componentes/AnelDoDia";
import type { ValorCheckIn } from "@/componentes/BotoesCheckIn";
import { EstadoMotivacional } from "@/componentes/EstadoMotivacional";
import { EstadoVazio } from "@/componentes/EstadoVazio";
import { entradaMotivacao, HabitoMini } from "@/componentes/Habitos";
import { ItemDoDia } from "@/componentes/ItemDoDia";
import { SeloOfensiva } from "@/componentes/SeloOfensiva";
import { type PontoSubindo, SobePontos } from "@/componentes/SobePontos";
import type { Dados, Item } from "@/dados/tipos";
import { useDados } from "@/estado/DadosProvider";
import { FolhaDia } from "@/folhas/DiaDaAgenda";
import { FolhaFormulario, FolhaItem } from "@/folhas/Folhas";
import { haQuanto, hora, legendaCurta, somarDias } from "@/lib/datas";
import { motivacaoGeral } from "@/logica/motivacional";
import { estaPendente, estaResolvido, textoDeOntem } from "@/logica/resolvido";
import { useTema } from "@/tema/TemaProvider";
import { espaco, TOQUE_MINIMO } from "@/tema/tokens";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Card } from "@/ui/Card";
import { FAB } from "@/ui/FAB";
import { Pulsar } from "@/ui/movimento";
import { Secao, Tela } from "@/ui/Tela";
import { useFeedback } from "@/ui/Feedback";
import { Texto } from "@/ui/Texto";

const resolvido = (i: Item) => estaResolvido(i.status);
/** O item resolvido desce para Resolvidos 1,5 s depois do toque (§3.2). */
const ATRASO_FEITOS = 1500;
/** Dia em que o card "Fechar ontem" foi escondido com "Agora não" (vale até o dia seguinte). */
const CHAVE_ONTEM_ESCONDIDO = "lifelogs.ontemEscondidoEm";

export default function Hoje() {
  const { dados, definirStatus } = useDados();
  const { cores } = useTema();
  const feedback = useFeedback();
  const [itemAberto, setItemAberto] = useState<string | null>(null);
  const [formulario, setFormulario] = useState(false);
  const [diaOntem, setDiaOntem] = useState(false);
  const [ontemEscondidoEm, setOntemEscondidoEm] = useState<string | null>(null);
  const [feitosAbertos, setFeitosAbertos] = useState(false);
  const [recentes, setRecentes] = useState<ReadonlySet<string>>(new Set());
  const [subindo, setSubindo] = useState<{ itemId: string; chave: number; pontos: PontoSubindo[] } | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const hojeVisto = useRef(dados.hoje);

  useEffect(() => {
    const t = timers.current;
    return () => t.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(CHAVE_ONTEM_ESCONDIDO)
      .then(setOntemEscondidoEm)
      .catch(() => undefined);
  }, []);

  // Virada do dia com o app aberto (§3.2): os dados já vêm do dia novo; a tela volta ao
  // estado inicial e avisa.
  useEffect(() => {
    if (hojeVisto.current === dados.hoje) return;
    hojeVisto.current = dados.hoje;
    timers.current.forEach(clearTimeout);
    timers.current.clear();
    setRecentes(new Set());
    setSubindo(null);
    setItemAberto(null);
    setDiaOntem(false);
    setFeitosAbertos(false);
    feedback.toast("Novo dia");
  }, [dados.hoje, feedback]);

  const esconderOntem = () => {
    setOntemEscondidoEm(dados.hoje);
    AsyncStorage.setItem(CHAVE_ONTEM_ESCONDIDO, dados.hoje).catch(() => undefined);
  };

  const segurarNaLista = useCallback((id: string) => {
    setRecentes((s) => new Set(s).add(id));
    clearTimeout(timers.current.get(id));
    timers.current.set(
      id,
      setTimeout(() => {
        setRecentes((s) => {
          const n = new Set(s);
          n.delete(id);
          return n;
        });
      }, ATRASO_FEITOS),
    );
  }, []);

  const mostrarPontos = (item: Item) => {
    const pontos = item.vinculos.flatMap((v) => {
      const h = dados.habitos.find((x) => x.id === v.habitoId);
      return h ? [{ habitoNome: h.nome, cor: h.mascote.cor, pontos: v.pontos }] : [];
    });
    if (pontos.length) setSubindo({ itemId: item.chave, chave: Date.now(), pontos });
  };

  // O provider decide se o status mudou; o "+pontos" e o atraso só acontecem se mudou
  // (um 2º toque rápido, com o mesmo alvo, não repete nada).
  const concluir = (item: Item) => {
    const novo = item.status === "concluida" ? "pendente" : "concluida";
    if (!definirStatus(item.chave, novo) || novo !== "concluida") return;
    segurarNaLista(item.chave);
    mostrarPontos(item);
  };

  const checkIn = (item: Item, v: ValorCheckIn) => {
    if (!definirStatus(item.chave, v ?? "pendente")) return;
    if (v) segurarNaLista(item.chave);
    if (v === "fui") mostrarPontos(item);
  };

  // Na lista: o que falta, o que acabou de ser resolvido (1,5 s) e os cancelados (riscados).
  const pendentes = dados.itens.filter((i) => !resolvido(i) || recentes.has(i.chave));
  const feitos = dados.itens.filter((i) => resolvido(i) && !recentes.has(i.chave));
  const comHorario = pendentes
    .filter((i) => i.inicio !== undefined)
    .sort((a, b) => (a.inicio ?? 0) - (b.inicio ?? 0));
  const semHorario = pendentes.filter((i) => i.inicio === undefined);

  const linha = (item: Item) => (
    <View key={item.chave}>
      <ItemDoDiaConectado
        item={item}
        dados={dados}
        aoConcluir={() => concluir(item)}
        aoCheckIn={(v) => checkIn(item, v)}
        aoTocar={() => setItemAberto(item.chave)}
      />
      {subindo?.itemId === item.chave ? <SobePontos key={subindo.chave} pontos={subindo.pontos} /> : null}
    </View>
  );

  const vazioTotal = dados.itens.length === 0 && dados.habitos.length === 0;
  // Cancelado não impede o "Tudo feito"; o item que acabou de ser resolvido ainda segura a lista.
  const tudoFeito =
    dados.itens.length > 0 &&
    !dados.itens.some((i) => estaPendente(i.status) || recentes.has(i.chave)) &&
    dados.itens.some((i) => resolvido(i));
  const ontem = ontemEscondidoEm === dados.hoje ? null : textoDeOntem(dados.ontem);
  const dataOntem = somarDias(dados.hoje, -1);

  return (
    <Tela
      titulo="Hoje"
      legenda={legendaCurta(dados.hoje)}
      direita={
        <>
          <Pressable
            onPress={() => router.push("/ofensiva")}
            accessibilityRole="button"
            accessibilityLabel={`Ofensiva geral: ${dados.geral.ofensiva.dias} dias. Abrir`}
            style={{ minHeight: TOQUE_MINIMO, justifyContent: "center" }}
          >
            <Pulsar gatilho={dados.geral.ofensiva.mantidaHoje}>
              <SeloOfensiva
                dias={dados.geral.ofensiva.dias}
                mantidaHoje={dados.geral.ofensiva.mantidaHoje}
                tamanho="md"
              />
            </Pulsar>
          </Pressable>
          <BotaoIcone icone={Settings} rotulo="Ajustes" aoTocar={() => router.push("/ajustes")} />
        </>
      }
      sobreposto={<FAB rotulo="Nova atividade para hoje" aoTocar={() => setFormulario(true)} />}
    >
      {vazioTotal ? (
        <EstadoVazio
          expressao="feliz"
          titulo="Seu dia está livre"
          acao={{ texto: "Adicionar atividade", aoTocar: () => setFormulario(true) }}
          acaoSecundaria={{ texto: "Criar hábito", aoTocar: () => router.push("/habito/novo") }}
        >
          <Texto variante="legenda" cor="textoSecundario" alinhar="center">
            Seu agente do OpenBot também pode montar a semana para você.
          </Texto>
        </EstadoVazio>
      ) : (
        <>
          <ResumoDoDia dados={dados} />

          {dados.habitos.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: -espaco.margem }}
              contentContainerStyle={{ paddingHorizontal: espaco.margem, gap: espaco[3] }}
            >
              {dados.habitos.map((h) => (
                <HabitoMini key={h.id} habito={h} aoTocar={() => router.push(`/habito/${h.id}`)} />
              ))}
            </ScrollView>
          ) : (
            <Botao texto="Criar hábito" variante="secundario" aoTocar={() => router.push("/habito/novo")} />
          )}

          {ontem ? (
            <Card>
              <Texto variante="corpoForte">{ontem}</Texto>
              <View style={{ flexDirection: "row", gap: espaco[2], marginTop: espaco[2] }}>
                <Botao texto="Resolver" aoTocar={() => setDiaOntem(true)} />
                <Botao texto="Agora não" variante="texto" aoTocar={esconderOntem} />
              </View>
            </Card>
          ) : null}

          {tudoFeito ? (
            <EstadoVazio expressao="feliz" titulo="Tudo feito por hoje" />
          ) : pendentes.length === 0 ? (
            <Card>
              <Texto cor="textoSecundario">Nada agendado para hoje</Texto>
              <Botao texto="Adicionar" variante="texto" aoTocar={() => setFormulario(true)} />
            </Card>
          ) : (
            <>
              {comHorario.length > 0 ? (
                <>
                  <Secao titulo="Com horário" />
                  <Card estilo={{ paddingVertical: espaco[1], paddingHorizontal: 0 }}>
                    {comHorario.map((item, idx) => {
                      const anterior = comHorario[idx - 1];
                      const marcarAgora =
                        (item.inicio ?? 0) > dados.agoraMinutos &&
                        (anterior === undefined || (anterior.inicio ?? 0) <= dados.agoraMinutos);
                      return (
                        <View key={item.chave}>
                          {marcarAgora ? <LinhaAgora minutos={dados.agoraMinutos} /> : null}
                          {linha(item)}
                        </View>
                      );
                    })}
                  </Card>
                </>
              ) : null}
              {semHorario.length > 0 ? (
                <>
                  <Secao titulo="Sem horário" />
                  <Card estilo={{ paddingVertical: espaco[1], paddingHorizontal: 0 }}>
                    {semHorario.map(linha)}
                  </Card>
                </>
              ) : null}
            </>
          )}

          {feitos.length > 0 ? (
            <>
              <Pressable
                onPress={() => setFeitosAbertos((v) => !v)}
                accessibilityRole="button"
                accessibilityState={{ expanded: feitosAbertos || tudoFeito }}
                style={{ flexDirection: "row", alignItems: "center", gap: espaco[1], minHeight: TOQUE_MINIMO, marginTop: espaco[2] }}
              >
                {feitosAbertos || tudoFeito ? (
                  <ChevronDown size={20} color={cores.textoSecundario} />
                ) : (
                  <ChevronRight size={20} color={cores.textoSecundario} />
                )}
                <Texto variante="secao" cor="textoSecundario">
                  Resolvidos ({feitos.length})
                </Texto>
              </Pressable>
              {feitosAbertos || tudoFeito ? (
                <Card estilo={{ paddingVertical: espaco[1], paddingHorizontal: 0 }}>{feitos.map(linha)}</Card>
              ) : null}
            </>
          ) : null}
        </>
      )}

      <FolhaItem
        item={itemAberto ? (dados.itens.find((i) => i.chave === itemAberto) ?? null) : null}
        aoMudarStatus={(s) => itemAberto && definirStatus(itemAberto, s)}
        aoFechar={() => setItemAberto(null)}
      />
      <FolhaFormulario visivel={formulario} aoFechar={() => setFormulario(false)} />
      <FolhaDia dia={diaOntem ? { data: dataOntem } : null} aoFechar={() => setDiaOntem(false)} />
    </Tela>
  );
}

function ItemDoDiaConectado({
  item,
  dados,
  aoConcluir,
  aoCheckIn,
  aoTocar,
}: {
  item: Item;
  dados: Dados;
  aoConcluir: () => void;
  aoCheckIn: (v: ValorCheckIn) => void;
  aoTocar: () => void;
}) {
  const vinculos = item.vinculos.flatMap((v) => {
    const h = dados.habitos.find((x) => x.id === v.habitoId);
    return h ? [{ habito: h, dificuldade: v.dificuldade }] : [];
  });
  const agora = dados.agoraMinutos;
  const referencia = item.tipo === "evento" ? (item.fim ?? item.inicio) : item.inicio;
  const atrasado = item.status === "pendente" && referencia !== undefined && referencia < agora;
  return (
    <ItemDoDia
      tipo={item.tipo}
      titulo={item.titulo}
      inicio={item.inicio}
      fim={item.fim}
      diaInteiro={item.diaInteiro}
      status={item.status}
      vinculos={vinculos}
      serie={item.serie}
      criadoPorIA={item.criadoPorIA}
      lembrete={item.lembrete != null}
      pendenteSync={item.pendenteSync}
      checkInHabilitado={item.inicio === undefined || item.inicio <= agora}
      legenda={atrasado && referencia !== undefined ? haQuanto(agora - referencia) : undefined}
      aoConcluir={aoConcluir}
      aoCheckIn={aoCheckIn}
      aoTocar={aoTocar}
    />
  );
}

function LinhaAgora({ minutos }: { minutos: number }) {
  const { cores } = useTema();
  return (
    <View
      accessible
      accessibilityLabel={`Agora, ${hora(minutos)}`}
      style={{ flexDirection: "row", alignItems: "center", gap: espaco[2], paddingHorizontal: espaco[3] }}
    >
      <Texto variante="micro" cor="acento" numerico>
        {hora(minutos)}
      </Texto>
      <View style={{ flex: 1, height: 1.5, backgroundColor: cores.acento }} />
    </View>
  );
}

function ResumoDoDia({ dados }: { dados: Dados }) {
  const { cores } = useTema();
  // Vem do servidor (`summary` de GET /today); depois de um toque, a estimativa do otimista.
  const r = dados.geral.resumo;
  const motivacao = motivacaoGeral(dados.habitos.map(entradaMotivacao), dados.geral.ofensiva.dias, {
    mantida: dados.geral.ofensiva.mantidaHoje,
    bateuMeta: dados.geral.bateuMeta,
  });
  const linhaNivel = (
    Icone: typeof Flame,
    cor: string,
    texto: string,
    completo: boolean,
  ) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[2] }}>
      <Icone size={16} color={cor} strokeWidth={2.2} />
      <Texto variante="legenda" cor="textoSecundario" style={{ flex: 1 }} numerico>
        {texto}
      </Texto>
      {completo ? <Check size={16} color={cores.sucesso} strokeWidth={3} /> : null}
    </View>
  );
  return (
    <Card>
      <View style={{ gap: espaco[3] }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[4] }}>
          <AnelDoDia
            valor={r.progresso}
            tamanho="md"
            estado={r.todosDeFolga ? "folga" : dados.geral.bateuMeta ? "metaBatida" : "normal"}
          />
          {r.todosDeFolga ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[2], flex: 1 }}>
              <Moon size={20} color={cores.textoSecundario} />
              <Texto cor="textoSecundario" style={{ flex: 1 }}>
                Dia de folga · a ofensiva não quebra hoje
              </Texto>
            </View>
          ) : (
            <EstadoMotivacional motivacao={motivacao} />
          )}
        </View>
        {r.todosDeFolga ? null : (
          <View style={{ gap: espaco[1] }}>
            {linhaNivel(
              Flame,
              cores.fogo,
              `Manter a ofensiva · ${r.comOfensiva} de ${r.ativos} hábitos`,
              r.ativos > 0 && r.comOfensiva === r.ativos,
            )}
            {linhaNivel(
              Trophy,
              cores.sucesso,
              `Bater a meta · ${r.comMeta} de ${r.ativos} hábitos`,
              r.ativos > 0 && r.comMeta === r.ativos,
            )}
          </View>
        )}
      </View>
    </Card>
  );
}
