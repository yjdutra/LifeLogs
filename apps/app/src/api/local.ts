import { calendarioDeExemplo, exemploCompleto } from "@/dados/exemplo";
import type { Dados, DataCivil, Habito, Item } from "@/dados/tipos";
import { datasDoMes, diaDaSemana, indiceNaSemana, somarDias } from "@/lib/datas";
import { chaveDaOcorrencia, derivar, type EstadoLocal } from "@/estado/otimista";
import { fusoDoUsuario, instanteNoFuso } from "@/lib/relogio";
import { PONTOS_DO_NIVEL } from "@/logica/dificuldade";

import { dificuldadeDaApi, type EdicaoDeItem, type PedidoDeHabito, type PedidoDeItem, regraDaApi } from "./contrato";
import type { ApiDeDados } from "./dados";

/**
 * Implementação LOCAL das funções de dados: os dados de exemplo e, por cima, o que for
 * criado, editado ou registrado no aparelho, em memória. Só para testes e para a flag de
 * desenvolvimento `EXPO_PUBLIC_DADOS_EXEMPLO=1` (api/dados.ts); o build de produção não a
 * carrega. Nada aqui é regra: um item criado aparece só na data dele (a série não é
 * expandida), um hábito novo começa zerado e os pontos usam a estimativa do otimista.
 */

interface ItemLocal {
  data: DataCivil;
  item: Item;
}

interface Armazem {
  itens: ItemLocal[];
  edicoesDeItem: Map<string, CamposDoItem>;
  excluidos: Set<string>;
  habitosNovos: { id: string; pedido: PedidoDeHabito }[];
  edicoesDeHabito: Map<string, PedidoDeHabito>;
  arquivados: Set<string>;
  /** Registros e avulsos, como se o servidor os tivesse gravado. */
  toques: { status: Record<string, Item["status"]>; avulsos: EstadoLocal["avulsos"][number][] };
}

const vazio = (): Armazem => ({
  itens: [],
  edicoesDeItem: new Map(),
  excluidos: new Set(),
  habitosNovos: [],
  edicoesDeHabito: new Map(),
  arquivados: new Set(),
  toques: { status: {}, avulsos: [] },
});

let armazem = vazio();
let sequencia = 0;
const novoId = (prefixo: string) => `${prefixo}-local-${Date.now().toString(36)}-${++sequencia}`;

/** Para testes. */
export function redefinirLocal(): void {
  armazem = vazio();
}

/** O que um pedido (criação ou edição) pode mudar num item. */
type CamposDoItem = Partial<PedidoDeItem> & { links?: PedidoDeItem["links"] };

const minutosDe = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

function aplicarNoItem(item: Item, p: CamposDoItem): Item {
  const tipo = p.type ? (p.type === "event" ? "evento" : "atividade") : item.tipo;
  const inicio = p.startTime !== undefined ? (p.startTime === null ? undefined : minutosDe(p.startTime)) : item.inicio;
  const duracao =
    p.durationMinutes !== undefined
      ? p.durationMinutes
      : item.fim !== undefined && item.inicio !== undefined
        ? item.fim - item.inicio
        : null;
  return {
    ...item,
    tipo,
    titulo: p.title ?? item.titulo,
    inicio,
    fim: tipo === "evento" && inicio !== undefined && duracao ? inicio + duracao : undefined,
    diaInteiro: tipo === "evento" && inicio === undefined,
    regra: p.recurrence !== undefined ? (p.recurrence ? regraDaApi(p.recurrence) : null) : item.regra,
    serie: p.recurrence !== undefined ? p.recurrence !== null : item.serie,
    lembrete: p.reminderMinutesBefore !== undefined ? p.reminderMinutesBefore : item.lembrete,
    vinculos: p.links
      ? p.links.map((h) => {
          const dificuldade = dificuldadeDaApi(h.difficulty);
          return { habitoId: h.habitId, dificuldade, pontos: PONTOS_DO_NIVEL[dificuldade] };
        })
      : item.vinculos,
  };
}

/** Um hábito recém-criado: sem histórico, sem pontos, sem ofensiva. */
function habitoNovo(hoje: DataCivil, id: string, p: PedidoDeHabito): Habito {
  const segunda = somarDias(hoje, -indiceNaSemana(hoje));
  const estados = Array.from({ length: 7 }, (_, i) => {
    const d = somarDias(segunda, i);
    return d < hoje ? "antesDoInicio" : d > hoje ? "futuro" : p.activeWeekdays.includes(diaDaSemana(d)) ? "pendente" : "inativo";
  }) as Habito["semana"]["estados"];
  return {
    id,
    nome: p.name,
    mascote: { forma: p.icon, cor: p.color },
    meta: p.dailyGoal,
    diasAtivos: [...p.activeWeekdays],
    folgaHoje: !p.activeWeekdays.includes(diaDaSemana(hoje)),
    pontosHoje: 0,
    bateuMeta: false,
    ofensiva: { dias: 0, mantidaHoje: false, recorde: false },
    semana: { estados, diasComMeta: 0, diasAtivos: 0 },
  };
}

function editarHabitoLocal(h: Habito, hoje: DataCivil, p: PedidoDeHabito): Habito {
  return {
    ...h,
    nome: p.name,
    mascote: { forma: p.icon, cor: p.color },
    meta: p.dailyGoal,
    diasAtivos: [...p.activeWeekdays],
    folgaHoje: !p.activeWeekdays.includes(diaDaSemana(hoje)),
  };
}

function itensDoDia(data: DataCivil, base: Item[]): Item[] {
  const criados = armazem.itens.filter((i) => i.data === data).map((i) => i.item);
  return [...base, ...criados]
    .filter((i) => !armazem.excluidos.has(i.id) && !armazem.excluidos.has(i.chave))
    .map((i) => {
      const e = armazem.edicoesDeItem.get(i.id);
      return e ? aplicarNoItem(i, e) : i;
    });
}

function montarHoje(data: DataCivil): Dados {
  const { dados: base } = exemploCompleto(data, instanteNoFuso(new Date(), fusoDoUsuario()).minutos);
  const habitos = [...base.habitos, ...armazem.habitosNovos.map((h) => habitoNovo(data, h.id, h.pedido))]
    .filter((h) => !armazem.arquivados.has(h.id))
    .map((h) => {
      const e = armazem.edicoesDeHabito.get(h.id);
      return e ? editarHabitoLocal(h, data, e) : h;
    });
  const semToques: Dados = { ...base, habitos, itens: itensDoDia(data, base.itens) };
  return { ...derivar(semToques, { ...armazem.toques }), carregadoEm: Date.now() };
}

/** Uma pausa curta, para o formulário mostrar o "salvando" como na API. */
const daqui = <T>(valor: T) => new Promise<T>((r) => setTimeout(() => r(valor), 0));

const hojeLocal = () => instanteNoFuso(new Date(), fusoDoUsuario()).data;

export const apiLocal: ApiDeDados & { hojeSincrono: (data: DataCivil) => Dados } = {
  hojeSincrono: montarHoje,

  carregarHoje: (data) => daqui(montarHoje(data)),

  carregarDia(data) {
    const hoje = hojeLocal();
    const itens = data === hoje ? montarHoje(data).itens : itensDoDia(data, []);
    const resolvidos = itens.filter((i) => ["concluida", "fui", "naoFui"].includes(i.status)).length;
    return daqui({ data, hoje, itens, total: itens.length, resolvidos });
  },

  carregarMes(mes) {
    const hoje = hojeLocal();
    const marcas: Record<DataCivil, "temItens"> = {};
    for (const d of datasDoMes(mes)) if (itensDoDia(d, d === hoje ? montarHoje(d).itens : []).length) marcas[d] = "temItens";
    return daqui(marcas);
  },

  carregarCalendario(habitoId, mes) {
    const c = calendarioDeExemplo(hojeLocal(), habitoId ?? "geral", mes);
    if (!c) return Promise.reject(new Error("Hábito não encontrado"));
    return daqui(c);
  },

  carregarVinculos(habitoId) {
    return daqui(exemploCompleto(hojeLocal(), 0).extras.get(habitoId)?.vinculos ?? []);
  },

  contarArquivados: () => daqui(armazem.arquivados.size),

  registrar(itemId, dataOriginal, status) {
    const chave = chaveDaOcorrencia(itemId, dataOriginal);
    armazem.toques.status[chave] = status;
    const dados = montarHoje(hojeLocal());
    const outroDia = itensDoDia(dataOriginal, []).find((i) => i.chave === chave);
    const item = dados.itens.find((i) => i.chave === chave) ?? (outroDia && { ...outroDia, status });
    if (!item) return Promise.reject(new Error("Ocorrência não encontrada"));
    return daqui({ item, habitos: dados.habitos.filter((h) => item.vinculos.some((v) => v.habitoId === h.id)) });
  },

  registrarAvulso(habitoId, nivel, descricao) {
    const id = novoId("avulso");
    armazem.toques.avulsos.push({ id, data: hojeLocal(), habitoId, nivel, pontos: PONTOS_DO_NIVEL[nivel], descricao });
    const habito = montarHoje(hojeLocal()).habitos.find((h) => h.id === habitoId);
    if (!habito) return Promise.reject(new Error("Hábito não encontrado"));
    return daqui({ id, habito });
  },

  descreverAvulso(_habitoId, id, descricao) {
    const a = armazem.toques.avulsos.find((x) => x.id === id);
    if (a) a.descricao = descricao ?? undefined;
    return daqui(undefined);
  },

  desfazerAvulso(habitoId, id) {
    armazem.toques.avulsos = armazem.toques.avulsos.filter((a) => a.id !== id);
    const habito = montarHoje(hojeLocal()).habitos.find((h) => h.id === habitoId);
    if (!habito) return Promise.reject(new Error("Hábito não encontrado"));
    return daqui({ habito });
  },

  criarItem(p) {
    const id = novoId("item");
    const vazioItem: Item = {
      id,
      chave: chaveDaOcorrencia(id, p.date),
      dataOriginal: p.date,
      data: p.date,
      tipo: "atividade",
      titulo: "",
      status: "pendente",
      vinculos: [],
      serie: false,
      criadoPorIA: false,
    };
    armazem.itens.push({ data: p.date, item: aplicarNoItem(vazioItem, p) });
    return daqui({ id });
  },

  editarItem(id, edicao: EdicaoDeItem) {
    const p: CamposDoItem = { ...edicao.pedido, links: edicao.links, type: edicao.converterPara };
    const criado = armazem.itens.find((i) => i.item.id === id);
    if (criado) {
      criado.item = aplicarNoItem(criado.item, p);
      // Item único criado aqui: mudar a data move o item.
      if (p.date && !criado.item.serie) criado.data = p.date;
    } else {
      armazem.edicoesDeItem.set(id, { ...armazem.edicoesDeItem.get(id), ...p });
    }
    return daqui({ avisos: [] });
  },

  excluirItem(id, escopo, dataOriginal) {
    armazem.excluidos.add(escopo === "this" && dataOriginal ? chaveDaOcorrencia(id, dataOriginal) : id);
    return daqui(undefined);
  },

  criarHabito(p) {
    const id = novoId("habito");
    armazem.habitosNovos.push({ id, pedido: p });
    return daqui({ id });
  },

  editarHabito(id, p) {
    const novo = armazem.habitosNovos.find((h) => h.id === id);
    if (novo) novo.pedido = p;
    else armazem.edicoesDeHabito.set(id, p);
    return daqui(undefined);
  },

  arquivarHabito(id) {
    armazem.arquivados.add(id);
    return daqui(undefined);
  },
};
