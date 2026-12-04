import { Bell, Calendar, Clock, Repeat, X } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { useCriarItem, useEditarItem } from "@/api/mutacoes";
import { CalendarioMes } from "@/componentes/CalendarioMes";
import { DificuldadeChip } from "@/componentes/DificuldadeChip";
import { Mascote } from "@/componentes/Mascote";
import { SeloIA } from "@/componentes/SeloIA";
import type { DataCivil, Habito, Item, RegraDeRecorrencia } from "@/dados/tipos";
import { useDados } from "@/estado/DadosProvider";
import {
  DIFICULDADE_PADRAO,
  type Escopo,
  type EstadoDoFormulario,
  estadoDoItem,
  estadoInicial,
  type ErrosDoFormulario,
  mascararHora,
  pedidoDeCriacao,
  pedidoDeEdicao,
  temHora,
  type TipoDoFormulario,
  validar,
} from "@/formularios/item";
import {
  atalhoDaRegra,
  type Atalho,
  INTERVALO_MAXIMO,
  ORDEM_DA_SEMANA,
  type Personalizado,
  personalizadoDaRegra,
  regraDoAtalho,
  regraPersonalizada,
  resumoDaRegra,
  rotulosDosAtalhos,
  semanaDoMesDe,
  VEZES_MAXIMO,
} from "@/formularios/repeticao";
import { haptico } from "@/lib/haptico";
import { diaDoMes, legendaCurta, mesDe, somarDias } from "@/lib/datas";
import { NIVEIS } from "@/logica/dificuldade";
import { ANTECEDENCIA_PADRAO, opcoesDeAntecedencia, rotuloDaAntecedencia } from "@/logica/lembrete";
import { usePermissaoDeNotificacao } from "@/notificacoes/ganchos";
import { abrirAjustesDoAndroid, devePerguntar, marcarPerguntado, type Permissao } from "@/notificacoes/push";
import { useTema } from "@/tema/TemaProvider";
import { espaco } from "@/tema/tokens";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { ChipOpcao, DiasDaSemana, Interruptor, LinhaOpcao, Passo, RotuloDeCampo, Segmentado } from "@/ui/Controles";
import { Folha } from "@/ui/Folha";
import { Texto } from "@/ui/Texto";

import { FolhaEscopo } from "./Folhas";

/**
 * Formulário do item (§3.10): criar e editar atividade ou evento, e o registro avulso.
 * Salva por `useCriarItem`/`useEditarItem` (TanStack Query → `apiDeDados`); o avulso usa
 * o registro otimista do DadosProvider. Editar uma ocorrência de série abre a folha Escopo.
 */
export interface FolhaFormularioProps {
  visivel: boolean;
  aoFechar: () => void;
  tipoInicial?: TipoDoFormulario;
  /** Data do item novo (Agenda: o dia selecionado). Padrão: hoje. */
  dataInicial?: DataCivil;
  /** Edição: a ocorrência aberta (o item, a data em que ela cai e a data original). */
  item?: Item;
}

export function FolhaFormulario(props: FolhaFormularioProps) {
  // Montado só enquanto aberto: cada abertura começa do zero.
  if (!props.visivel) return null;
  return <FormularioAberto {...props} />;
}

const DATADAS: readonly Atalho[] = ["semanal", "mensalDia", "mensalSemana"];

function FormularioAberto({ aoFechar, tipoInicial, dataInicial, item }: FolhaFormularioProps) {
  const { dados, habito, registrarAvulso } = useDados();
  const { cores } = useTema();
  const criar = useCriarItem();
  const editar = useEditarItem();
  // Como o formulário abriu: a edição manda só o que mudou em relação a isto.
  const [inicial] = useState<EstadoDoFormulario>(() =>
    item
      ? estadoDoItem(item, item.data, dados.agoraMinutos)
      : estadoInicial({ data: dataInicial ?? dados.hoje, agoraMinutos: dados.agoraMinutos, tipo: tipoInicial }),
  );
  const [e, setE] = useState<EstadoDoFormulario>(inicial);
  const [erros, setErros] = useState<ErrosDoFormulario>({});
  const [folha, setFolha] = useState<null | "data" | "repeticao" | "habitos" | "escopo" | "permissao">(null);
  const notificacoes = usePermissaoDeNotificacao();
  const [horaAberta, setHoraAberta] = useState(e.hora !== "");
  const salvando = criar.isPending || editar.isPending;
  const editando = !!item;

  const mudar = (parcial: Partial<EstadoDoFormulario>) => {
    setE((atual) => ({ ...atual, ...parcial }));
    // o erro some quando o campo muda
    setErros((atual) => {
      const novo = { ...atual };
      for (const k of Object.keys(parcial)) delete novo[k as keyof ErrosDoFormulario];
      return novo;
    });
  };

  /** Trocar a data leva junto o atalho ancorado nela ("Semanal na quarta" vira o novo dia). */
  const mudarData = (data: DataCivil) => {
    const atalho = atalhoDaRegra(e.regra, e.data);
    const regra = DATADAS.includes(atalho) ? regraDoAtalho(atalho, data) : e.regra;
    mudar({ data, regra });
  };

  const fechar = () => {
    setFolha(null);
    aoFechar();
  };

  /** Ligar o "Avisar" começa em 10 min; na 1ª vez, a folha explicativa antes do pedido (§6.2). */
  const avisar = (ligado: boolean) => {
    if (!ligado) return mudar({ lembrete: null });
    mudar({ lembrete: ANTECEDENCIA_PADRAO });
    void devePerguntar().then((sim) => {
      if (!sim) return;
      void marcarPerguntado();
      setFolha("permissao");
    });
  };

  const enviar = async (escopo?: Escopo) => {
    try {
      if (item) {
        await editar.mutateAsync({
          id: item.id,
          edicao: pedidoDeEdicao(e, inicial, { data: item.data, dataOriginal: item.dataOriginal, serie: item.serie }, escopo),
        });
      } else {
        await criar.mutateAsync(pedidoDeCriacao(e));
      }
      haptico.leve();
      fechar();
    } catch {
      // toast e háptico de erro vêm da mutação; o formulário fica aberto com o que foi digitado
      setFolha(null);
    }
  };

  const salvar = () => {
    if (salvando) return;
    if (e.tipo === "avulso") {
      const v = validar(e);
      setErros(v);
      if (e.habitoAvulso && !v.habitoAvulso) {
        registrarAvulso(e.habitoAvulso, e.nivelAvulso, e.descricao);
        fechar();
      }
      return;
    }
    const v = validar(e);
    setErros(v);
    if (Object.keys(v).length > 0) {
      haptico.erro();
      return;
    }
    if (item?.serie) setFolha("escopo");
    else void enviar();
  };

  const tipos = [
    { id: "atividade" as const, texto: "Atividade" },
    { id: "evento" as const, texto: "Evento" },
    { id: "avulso" as const, texto: "Avulso", desabilitado: editando },
  ];
  const amanha = somarDias(dados.hoje, 1);
  const outraData = e.data !== dados.hoje && e.data !== amanha;
  const textoBotao = e.tipo === "avulso" ? "Registrar" : editando ? "Salvar" : "Criar";

  return (
    <Folha
      visivel
      alta
      aoFechar={fechar}
      titulo={editando ? "Editar" : "Novo"}
      rodape={<Botao texto={textoBotao} aoTocar={salvar} carregando={salvando} />}
    >
      <Segmentado rotulo="Tipo" opcoes={tipos} valor={e.tipo} aoMudar={(tipo) => mudar({ tipo })} />

      {e.tipo === "avulso" ? (
        <CamposAvulso e={e} erros={erros} habitos={dados.habitos} mudar={mudar} />
      ) : (
        <>
          <Campo
            rotulo="Título"
            value={e.titulo}
            onChangeText={(titulo) => mudar({ titulo })}
            erro={erros.titulo}
            placeholder={e.tipo === "evento" ? "Ex.: Mentoria" : "Ex.: Duolingo"}
            autoFocus={!editando}
            returnKeyType="done"
            // Enter com só o título cria uma atividade de hoje sem hora (§3.10).
            onSubmitEditing={salvar}
            maxLength={200}
          />

          <RotuloDeCampo>Quando</RotuloDeCampo>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: espaco[2] }}>
            <ChipOpcao texto="Hoje" selecionado={e.data === dados.hoje} aoTocar={() => mudarData(dados.hoje)} />
            <ChipOpcao texto="Amanhã" selecionado={e.data === amanha} aoTocar={() => mudarData(amanha)} />
            <ChipOpcao
              texto={outraData ? legendaCurta(e.data) : "Escolher data"}
              selecionado={outraData}
              aoTocar={() => setFolha("data")}
              icone={<Calendar size={14} color={outraData ? cores.acento : cores.textoSecundario} />}
            />
          </View>

          {e.tipo === "atividade" ? (
            horaAberta ? (
              <View style={{ flexDirection: "row", alignItems: "flex-end", gap: espaco[2] }}>
                <View style={{ flex: 1 }}>
                  <CampoHora rotulo="Hora" valor={e.hora} erro={erros.hora} aoMudar={(hora) => mudar({ hora })} />
                </View>
                <BotaoIcone
                  icone={X}
                  rotulo="Tirar a hora"
                  cor={cores.textoSecundario}
                  aoTocar={() => {
                    setHoraAberta(false);
                    mudar({ hora: "" });
                  }}
                />
              </View>
            ) : (
              <View style={{ flexDirection: "row" }}>
                <ChipOpcao
                  texto="Sem hora · adicionar"
                  rotulo="Adicionar hora"
                  aoTocar={() => setHoraAberta(true)}
                  icone={<Clock size={14} color={cores.textoSecundario} />}
                />
              </View>
            )
          ) : (
            <>
              <Interruptor rotulo="Dia inteiro" valor={e.diaInteiro} aoMudar={(diaInteiro) => mudar({ diaInteiro })} />
              {!e.diaInteiro ? (
                <View style={{ flexDirection: "row", gap: espaco[3] }}>
                  <View style={{ flex: 1 }}>
                    <CampoHora rotulo="Início" valor={e.inicio} erro={erros.inicio} aoMudar={(inicio) => mudar({ inicio })} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <CampoHora rotulo="Fim" valor={e.fim} erro={erros.fim} aoMudar={(fim) => mudar({ fim })} />
                  </View>
                </View>
              ) : null}
            </>
          )}

          <RotuloDeCampo>Repetir</RotuloDeCampo>
          <View style={{ flexDirection: "row" }}>
            <ChipOpcao
              texto={resumoDaRegra(e.regra)}
              selecionado={!!e.regra}
              aoTocar={() => setFolha("repeticao")}
              icone={<Repeat size={14} color={e.regra ? cores.acento : cores.textoSecundario} />}
            />
          </View>
          {erros.regra ? (
            <Texto variante="legenda" cor="perigo">
              {erros.regra}
            </Texto>
          ) : null}

          <RotuloDeCampo>Hábitos</RotuloDeCampo>
          {e.vinculos.map((v) => {
            const h = habito(v.habitoId);
            if (!h) return null;
            return (
              <View key={v.habitoId} style={{ gap: espaco[2] }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[2] }}>
                  <Mascote forma={h.mascote.forma} cor={h.mascote.cor} tamanho={24} />
                  <Texto style={{ flex: 1 }} peso={600}>
                    {h.nome}
                  </Texto>
                  <BotaoIcone
                    icone={X}
                    rotulo={`Tirar ${h.nome}`}
                    cor={cores.textoSecundario}
                    tamanho={18}
                    aoTocar={() => mudar({ vinculos: e.vinculos.filter((x) => x.habitoId !== v.habitoId) })}
                  />
                </View>
                <View style={{ flexDirection: "row", gap: espaco[2] }}>
                  {NIVEIS.map((n) => (
                    <DificuldadeChip
                      key={n}
                      nivel={n}
                      modo="selecionar"
                      selecionado={v.dificuldade === n}
                      aoTocar={() =>
                        mudar({
                          vinculos: e.vinculos.map((x) => (x.habitoId === v.habitoId ? { ...x, dificuldade: n } : x)),
                        })
                      }
                    />
                  ))}
                </View>
              </View>
            );
          })}
          <View style={{ flexDirection: "row" }}>
            <ChipOpcao
              texto={e.vinculos.length === 0 ? "Sem hábito" : "Adicionar hábito"}
              aoTocar={() => setFolha("habitos")}
            />
          </View>

          {temHora(e) ? (
            <CamposAvisar
              lembrete={e.lembrete}
              permissao={notificacoes.permissao}
              aoLigar={avisar}
              aoEscolher={(lembrete) => mudar({ lembrete })}
              aoAtivar={() => void notificacoes.pedir()}
            />
          ) : null}

          {item?.criadoPorIA ? <SeloIA compacto={false} agente="Organizador pessoal" editadoDepois={false} /> : null}
        </>
      )}

      <FolhaData
        visivel={folha === "data"}
        hoje={dados.hoje}
        valor={e.data}
        aoEscolher={(d) => {
          mudarData(d);
          setFolha(null);
        }}
        aoFechar={() => setFolha(null)}
      />
      <FolhaRepeticao
        visivel={folha === "repeticao"}
        data={e.data}
        regra={e.regra}
        aoConfirmar={(regra) => {
          mudar({ regra });
          setFolha(null);
        }}
        aoFechar={() => setFolha(null)}
      />
      <FolhaHabitos
        visivel={folha === "habitos"}
        habitos={dados.habitos}
        escolhidos={e.vinculos.map((v) => v.habitoId)}
        aoConfirmar={(ids) => {
          const atuais = new Map(e.vinculos.map((v) => [v.habitoId, v]));
          mudar({ vinculos: ids.map((id) => atuais.get(id) ?? { habitoId: id, dificuldade: DIFICULDADE_PADRAO }) });
          setFolha(null);
        }}
        aoFechar={() => setFolha(null)}
      />
      <FolhaPermissao
        visivel={folha === "permissao"}
        aoAtivar={() => {
          setFolha(null);
          void notificacoes.pedir();
        }}
        aoFechar={() => setFolha(null)}
      />
      <FolhaEscopo
        visivel={folha === "escopo"}
        carregando={salvando}
        aoConfirmar={(escopo) => void enviar(escopo)}
        aoFechar={() => setFolha(null)}
      />
    </Folha>
  );
}

/** "Avisar" (§3.10, só com hora): interruptor + antecedência. */
function CamposAvisar({
  lembrete,
  permissao,
  aoLigar,
  aoEscolher,
  aoAtivar,
}: {
  lembrete: number | null;
  permissao: Permissao | null;
  aoLigar: (ligado: boolean) => void;
  aoEscolher: (minutos: number) => void;
  aoAtivar: () => void;
}) {
  const { cores } = useTema();
  const ligado = lembrete !== null;
  // No Expo Go e no web não há push: o lembrete fica salvo na conta, sem aviso aqui.
  const bloqueada = ligado && (permissao === "negada" || permissao === "perguntar");
  return (
    <View style={{ gap: espaco[2] }}>
      <Interruptor rotulo="Avisar" valor={ligado} aoMudar={aoLigar} />
      {ligado ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: espaco[2] }}>
          {opcoesDeAntecedencia(lembrete).map((m) => (
            <ChipOpcao
              key={m}
              texto={rotuloDaAntecedencia(m)}
              rotulo={m === 0 ? "Avisar na hora" : `Avisar ${rotuloDaAntecedencia(m)} antes`}
              selecionado={lembrete === m}
              aoTocar={() => aoEscolher(m)}
            />
          ))}
        </View>
      ) : null}
      {bloqueada ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[2] }}>
          <Bell size={14} color={cores.textoSecundario} />
          <Texto variante="legenda" cor="textoSecundario" style={{ flex: 1 }}>
            As notificações estão desligadas neste aparelho.
          </Texto>
          <Botao
            texto={permissao === "negada" ? "Abrir ajustes" : "Permitir"}
            variante="texto"
            aoTocar={permissao === "negada" ? () => void abrirAjustesDoAndroid() : aoAtivar}
          />
        </View>
      ) : null}
    </View>
  );
}

/** Folha explicativa antes do pedido de permissão (§6.2). */
function FolhaPermissao({ visivel, aoAtivar, aoFechar }: { visivel: boolean; aoAtivar: () => void; aoFechar: () => void }) {
  return (
    <Folha visivel={visivel} aoFechar={aoFechar} titulo="Quer aviso dos seus eventos e atividades?">
      <Texto cor="textoSecundario">
        O LifeLogs manda uma notificação antes do horário de cada item com "Avisar" ligado.
      </Texto>
      <Botao texto="Ativar" aoTocar={aoAtivar} />
      <Botao texto="Agora não" variante="texto" aoTocar={aoFechar} />
    </Folha>
  );
}

function CampoHora({
  rotulo,
  valor,
  erro,
  aoMudar,
}: {
  rotulo: string;
  valor: string;
  erro?: string;
  aoMudar: (v: string) => void;
}) {
  return (
    <Campo
      rotulo={rotulo}
      value={valor}
      onChangeText={(t) => aoMudar(mascararHora(t))}
      erro={erro}
      placeholder="08:30"
      keyboardType="number-pad"
      maxLength={5}
    />
  );
}

function CamposAvulso({
  e,
  erros,
  habitos,
  mudar,
}: {
  e: EstadoDoFormulario;
  erros: ErrosDoFormulario;
  habitos: Habito[];
  mudar: (p: Partial<EstadoDoFormulario>) => void;
}) {
  return (
    <>
      <Texto variante="legenda" cor="textoSecundario">
        Algo que você fez fora da agenda. Conta para o hábito hoje.
      </Texto>
      <RotuloDeCampo>Hábito</RotuloDeCampo>
      {habitos.length === 0 ? (
        <Texto cor="textoSecundario">Crie um hábito primeiro, na aba Hábitos.</Texto>
      ) : (
        habitos.map((h) => (
          <LinhaOpcao
            key={h.id}
            texto={h.nome}
            selecionado={e.habitoAvulso === h.id}
            aoTocar={() => mudar({ habitoAvulso: h.id })}
            esquerda={<Mascote forma={h.mascote.forma} cor={h.mascote.cor} tamanho={28} />}
          />
        ))
      )}
      {erros.habitoAvulso ? (
        <Texto variante="legenda" cor="perigo">
          {erros.habitoAvulso}
        </Texto>
      ) : null}
      <RotuloDeCampo>Dificuldade</RotuloDeCampo>
      <View style={{ flexDirection: "row", gap: espaco[2] }}>
        {NIVEIS.map((n) => (
          <DificuldadeChip
            key={n}
            nivel={n}
            modo="selecionar"
            tamanho="md"
            selecionado={e.nivelAvulso === n}
            aoTocar={() => mudar({ nivelAvulso: n })}
          />
        ))}
      </View>
      <Campo
        rotulo="Descrição (opcional)"
        value={e.descricao}
        onChangeText={(descricao) => mudar({ descricao })}
        placeholder="Ex.: corri 30 min"
        maxLength={120}
      />
    </>
  );
}

/** Escolher data: o calendário do mês numa folha. */
export function FolhaData({
  visivel,
  hoje,
  valor,
  aoEscolher,
  aoFechar,
  titulo = "Escolher data",
}: {
  visivel: boolean;
  hoje: DataCivil;
  valor: DataCivil;
  aoEscolher: (d: DataCivil) => void;
  aoFechar: () => void;
  titulo?: string;
}) {
  const [mes, setMes] = useState(mesDe(valor));
  return (
    <Folha visivel={visivel} aoFechar={aoFechar} titulo={titulo}>
      <CalendarioMes mes={mes} selecionado={valor} hoje={hoje} aoSelecionar={aoEscolher} aoTrocarMes={setMes} />
    </Folha>
  );
}

/** Seleção múltipla de hábitos; cada escolhido vira uma linha com a própria dificuldade. */
function FolhaHabitos({
  visivel,
  habitos,
  escolhidos,
  aoConfirmar,
  aoFechar,
}: {
  visivel: boolean;
  habitos: Habito[];
  escolhidos: string[];
  aoConfirmar: (ids: string[]) => void;
  aoFechar: () => void;
}) {
  if (!visivel) return null;
  return <FolhaHabitosAberta habitos={habitos} escolhidos={escolhidos} aoConfirmar={aoConfirmar} aoFechar={aoFechar} />;
}

function FolhaHabitosAberta({
  habitos,
  escolhidos,
  aoConfirmar,
  aoFechar,
}: {
  habitos: Habito[];
  escolhidos: string[];
  aoConfirmar: (ids: string[]) => void;
  aoFechar: () => void;
}) {
  const [sel, setSel] = useState(escolhidos);
  return (
    <Folha
      visivel
      aoFechar={aoFechar}
      titulo="Conta para"
      rodape={<Botao texto="Pronto" aoTocar={() => aoConfirmar(habitos.map((h) => h.id).filter((id) => sel.includes(id)))} />}
    >
      <Texto variante="legenda" cor="textoSecundario">
        Um item pode contar para vários hábitos, cada um com a sua dificuldade.
      </Texto>
      {habitos.length === 0 ? <Texto cor="textoSecundario">Nenhum hábito ainda.</Texto> : null}
      {habitos.map((h) => (
        <LinhaOpcao
          key={h.id}
          multipla
          texto={h.nome}
          selecionado={sel.includes(h.id)}
          aoTocar={() => setSel((s) => (s.includes(h.id) ? s.filter((x) => x !== h.id) : [...s, h.id]))}
          esquerda={<Mascote forma={h.mascote.forma} cor={h.mascote.cor} tamanho={28} />}
        />
      ))}
    </Folha>
  );
}

/** Folha Repetição (§3.10): atalhos + personalizado, com o resumo no topo. */
export function FolhaRepeticao(props: {
  visivel: boolean;
  data: DataCivil;
  regra: RegraDeRecorrencia | null;
  aoConfirmar: (regra: RegraDeRecorrencia | null) => void;
  aoFechar: () => void;
}) {
  if (!props.visivel) return null;
  return <RepeticaoAberta {...props} />;
}

function RepeticaoAberta({
  data,
  regra: inicial,
  aoConfirmar,
  aoFechar,
}: {
  data: DataCivil;
  regra: RegraDeRecorrencia | null;
  aoConfirmar: (regra: RegraDeRecorrencia | null) => void;
  aoFechar: () => void;
}) {
  const { dados } = useDados();
  const [atalho, setAtalho] = useState<Atalho>(() => atalhoDaRegra(inicial, data));
  const [p, setP] = useState<Personalizado>(() => personalizadoDaRegra(inicial, data));
  const [escolhendoFim, setEscolhendoFim] = useState(false);
  const regra = atalho === "personalizado" ? regraPersonalizada(p, data) : regraDoAtalho(atalho, data);
  const mudarP = (parcial: Partial<Personalizado>) => setP((x) => ({ ...x, ...parcial }));
  const semanaTexto = rotulosDosAtalhos(data).find((r) => r.id === "mensalSemana")?.texto.replace(/^Mensal /, "") ?? "";
  const fimData = p.fim.tipo === "ate" ? p.fim.data : somarDias(data, 30);

  return (
    <Folha
      visivel
      alta
      aoFechar={aoFechar}
      titulo="Repetição"
      rodape={<Botao texto="Pronto" aoTocar={() => aoConfirmar(regra)} />}
    >
      <Texto variante="corpoForte" accessibilityLiveRegion="polite">
        {resumoDaRegra(regra)}
      </Texto>
      {rotulosDosAtalhos(data).map((r) => (
        <LinhaOpcao
          key={r.id}
          texto={r.texto}
          selecionado={atalho === r.id}
          aoTocar={() => {
            // Ao abrir o personalizado, ele parte do atalho que estava escolhido.
            if (r.id === "personalizado" && atalho !== "personalizado") setP(personalizadoDaRegra(regra, data));
            setAtalho(r.id);
          }}
        />
      ))}

      {atalho === "personalizado" ? (
        <View style={{ gap: espaco[3] }}>
          <RotuloDeCampo>A cada</RotuloDeCampo>
          <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[3] }}>
            <Passo
              rotulo="Intervalo"
              valor={p.intervalo}
              min={1}
              max={INTERVALO_MAXIMO}
              aoMudar={(intervalo) => mudarP({ intervalo })}
            />
            <View style={{ flex: 1 }}>
              <Segmentado
                rotulo="Unidade"
                opcoes={[
                  { id: "dias" as const, texto: p.intervalo === 1 ? "dia" : "dias" },
                  { id: "semanas" as const, texto: p.intervalo === 1 ? "semana" : "semanas" },
                  { id: "meses" as const, texto: p.intervalo === 1 ? "mês" : "meses" },
                ]}
                valor={p.unidade}
                aoMudar={(unidade) => mudarP({ unidade })}
              />
            </View>
          </View>

          {p.unidade === "semanas" ? (
            <DiasDaSemana
              valor={p.diasDaSemana}
              aoAlternar={(dia) => {
                const dias = p.diasDaSemana.includes(dia)
                  ? p.diasDaSemana.filter((d) => d !== dia)
                  : [...p.diasDaSemana, dia];
                // Pelo menos um dia: tirar o último não faz nada.
                if (dias.length > 0) mudarP({ diasDaSemana: ORDEM_DA_SEMANA.filter((d) => dias.includes(d)) });
              }}
            />
          ) : null}

          {p.unidade === "meses" ? (
            <View>
              <LinhaOpcao
                texto={`No dia ${diaDoMes(data)}`}
                selecionado={p.mensal === "dia"}
                aoTocar={() => mudarP({ mensal: "dia" })}
              />
              <LinhaOpcao
                texto={semanaTexto.charAt(0).toUpperCase() + semanaTexto.slice(1)}
                legenda={semanaDoMesDe(data) === 5 ? "Meses sem a 5ª semana são pulados" : undefined}
                selecionado={p.mensal === "semana"}
                aoTocar={() => mudarP({ mensal: "semana" })}
              />
            </View>
          ) : null}

          <RotuloDeCampo>Termina</RotuloDeCampo>
          <View>
            <LinhaOpcao texto="Nunca" selecionado={p.fim.tipo === "nunca"} aoTocar={() => mudarP({ fim: { tipo: "nunca" } })} />
            <LinhaOpcao
              texto={p.fim.tipo === "ate" ? `Em ${legendaCurta(p.fim.data)}` : "Em uma data"}
              selecionado={p.fim.tipo === "ate"}
              aoTocar={() => {
                mudarP({ fim: { tipo: "ate", data: fimData } });
                setEscolhendoFim(true);
              }}
            />
            <LinhaOpcao
              texto="Após um número de vezes"
              selecionado={p.fim.tipo === "vezes"}
              aoTocar={() => mudarP({ fim: { tipo: "vezes", vezes: p.fim.tipo === "vezes" ? p.fim.vezes : 10 } })}
            />
            {p.fim.tipo === "vezes" ? (
              <Passo
                rotulo="Ocorrências"
                sufixo="vezes"
                valor={p.fim.vezes}
                min={1}
                max={VEZES_MAXIMO}
                aoMudar={(vezes) => mudarP({ fim: { tipo: "vezes", vezes } })}
              />
            ) : null}
          </View>
          <Texto variante="legenda" cor="textoTerciario">
            Começa em {legendaCurta(data)}.
          </Texto>
        </View>
      ) : null}

      <FolhaData
        visivel={escolhendoFim}
        titulo="Termina em"
        hoje={dados.hoje}
        valor={fimData}
        aoEscolher={(d) => {
          mudarP({ fim: { tipo: "ate", data: d < data ? data : d } });
          setEscolhendoFim(false);
        }}
        aoFechar={() => setEscolhendoFim(false)}
      />
    </Folha>
  );
}
