import type {
  Dados,
  DataCivil,
  EstadoDoDia,
  Habito,
  MesDoHistorico,
  OfensivaResumo,
  Recordes,
  SemanaResumo,
  StatusDoItem,
} from "@/dados/tipos";
import { indiceNaSemana, mesDe } from "@/lib/datas";
import type { NivelDificuldade } from "@/tema/tokens";

/**
 * Atualização otimista (interface.md, regra de ouro): o app mostra na hora o efeito de
 * um toque e, quando houver API, troca pelo valor que ela devolver. Nada aqui é a regra
 * oficial: o domínio decide pontos e ofensiva. A vista = dados do servidor + o que foi
 * tocado localmente; desfazer é só tirar o toque local.
 */

export interface RegistroAvulsoLocal {
  id: string;
  /** Dia do registro: só conta enquanto este for o `hoje` dos dados. */
  data: DataCivil;
  habitoId: string;
  nivel: NivelDificuldade;
  pontos: number;
  descricao?: string;
}

export interface EstadoLocal {
  /** Status tocado por ocorrência, com a chave de `chaveDoToque` (item + dia). */
  status: Readonly<Record<string, StatusDoItem>>;
  avulsos: readonly RegistroAvulsoLocal[];
}

export const ESTADO_LOCAL_VAZIO: EstadoLocal = { status: {}, avulsos: [] };

/**
 * Chave de um toque: a ocorrência, não só o item. Numa série a ocorrência de amanhã tem o
 * mesmo id (no domínio a ocorrência é itemId + dataOriginal); sem a data, o "concluída" de
 * ontem apareceria na de hoje. Os itens de `Dados.itens` são as ocorrências de `Dados.hoje`.
 */
export const chaveDoToque = (itemId: string, data: DataCivil): string => `${data}|${itemId}`;

/**
 * Os dois níveis estimados de uma soma de pontos (regra do domínio, só para o otimista):
 * ≥ 1 ponto mantém a ofensiva, pontos ≥ meta batem a meta. É o único lugar do app que
 * tira os níveis dos pontos; o resto lê `ofensiva.mantidaHoje` e `bateuMeta`, e o
 * valor que a API devolver substitui esta estimativa.
 */
export function estimarNiveis(pontos: number, meta: number): { mantida: boolean; bateuMeta: boolean } {
  return { mantida: pontos > 0, bateuMeta: pontos >= meta };
}

/** Só "concluída" e "fui" pontuam (dominio/agenda/status.ts, `resultadoPontua`). */
export const statusPontua = (s: StatusDoItem): boolean => s === "concluida" || s === "fui";

/** Pontos que o toque local soma (ou tira) de cada hábito. */
export function deltaPorHabito(base: Dados, local: EstadoLocal): Map<string, number> {
  const delta = new Map<string, number>();
  const somar = (id: string, n: number) => delta.set(id, (delta.get(id) ?? 0) + n);
  for (const item of base.itens) {
    const novo = local.status[chaveDoToque(item.id, base.hoje)];
    if (novo === undefined || novo === item.status) continue;
    const sinal = Number(statusPontua(novo)) - Number(statusPontua(item.status));
    if (sinal === 0) continue;
    for (const v of item.vinculos) somar(v.habitoId, sinal * v.pontos);
  }
  for (const a of local.avulsos) if (a.data === base.hoje) somar(a.habitoId, a.pontos);
  return delta;
}

function estadoDeHoje(mantida: boolean, bateuMeta: boolean, folga: boolean): EstadoDoDia {
  if (bateuMeta && mantida) return "metaBatida";
  if (mantida) return "ofensivaMantida";
  return folga ? "inativo" : "pendente";
}

const mantido = (e: EstadoDoDia) => e === "metaBatida" || e === "ofensivaMantida";

function trocarHoje(
  historico: MesDoHistorico[],
  semana: SemanaResumo,
  hoje: string,
  antes: EstadoDoDia,
  depois: EstadoDoDia,
  /** Dia de folga não entra no "x de y dias com meta" da semana (dominio/habitos/ofensiva.ts, `semana`). */
  contaNaSemana = true,
): { historico: MesDoHistorico[]; semana: SemanaResumo } {
  if (antes === depois) return { historico, semana };
  const metaDelta = Number(depois === "metaBatida") - Number(antes === "metaBatida");
  const mantidoDelta = Number(mantido(depois)) - Number(mantido(antes));
  const chave = mesDe(hoje);
  const novoHistorico = historico.map((m) =>
    m.mes !== chave
      ? m
      : {
          ...m,
          dias: m.dias.map((d) => (d.data === hoje ? { ...d, estado: depois } : d)),
          diasComMeta: m.diasComMeta + metaDelta,
          diasMantidos: m.diasMantidos + mantidoDelta,
        },
  );
  const i = indiceNaSemana(hoje);
  const estados = semana.estados.map((e, j) => (j === i ? depois : e));
  return {
    historico: novoHistorico,
    semana: { ...semana, estados, diasComMeta: semana.diasComMeta + (contaNaSemana ? metaDelta : 0) },
  };
}

/**
 * Ofensiva com o toque de hoje. Se passar do recorde, o recorde acompanha (e a chama
 * ganha o anel); se voltar para baixo dele, deixa de ser recorde. A maior ofensiva não
 * desce: o servidor diz qual era a anterior.
 */
function ajustarOfensiva(
  o: OfensivaResumo,
  recordes: Recordes,
  mantidaAgora: boolean,
): { ofensiva: OfensivaResumo; recordes: Recordes } {
  if (o.mantidaHoje === mantidaAgora) return { ofensiva: o, recordes };
  const dias = Math.max(0, o.dias + (mantidaAgora ? 1 : -1));
  const maiorOfensiva = Math.max(recordes.maiorOfensiva, dias);
  const recorde = mantidaAgora ? o.recorde || dias >= maiorOfensiva : o.recorde && dias >= maiorOfensiva;
  return {
    ofensiva: { ...o, mantidaHoje: mantidaAgora, dias, recorde },
    recordes: maiorOfensiva === recordes.maiorOfensiva ? recordes : { ...recordes, maiorOfensiva },
  };
}

export function aplicarPontos(h: Habito, delta: number, hoje: string): Habito {
  if (delta === 0) return h;
  const pontosHoje = Math.max(0, h.pontosHoje + delta);
  const niveis = estimarNiveis(pontosHoje, h.meta);
  const antes = estadoDeHoje(h.ofensiva.mantidaHoje, h.bateuMeta, h.folgaHoje);
  const depois = estadoDeHoje(niveis.mantida, niveis.bateuMeta, h.folgaHoje);
  return {
    ...h,
    pontosHoje,
    bateuMeta: niveis.bateuMeta,
    ...ajustarOfensiva(h.ofensiva, h.recordes, niveis.mantida),
    ...trocarHoje(h.historico, h.semana, hoje, antes, depois, !h.folgaHoje),
  };
}

/** Os dados como a tela deve mostrar: servidor + toques locais. */
export function derivar(base: Dados, local: EstadoLocal): Dados {
  if (local === ESTADO_LOCAL_VAZIO) return base;
  const delta = deltaPorHabito(base, local);
  const habitos = base.habitos.map((h) => aplicarPontos(h, delta.get(h.id) ?? 0, base.hoje));
  const itens = base.itens.map((i) => {
    const s = local.status[chaveDoToque(i.id, base.hoje)];
    return s === undefined || s === i.status ? i : { ...i, status: s };
  });

  // Geral: mantida com 1 item em qualquer hábito ATIVO hoje (registro num hábito de folga
  // conta para ele, não para o geral); meta quando todos os ativos batem a meta.
  const g = base.geral;
  const ativos = (lista: Habito[]) => lista.filter((h) => !h.folgaHoje);
  // Lê os níveis de cada hábito; se o toque não mexeu no conjunto, vale o que o servidor disse.
  const algumAntes = ativos(base.habitos).some((h) => h.ofensiva.mantidaHoje);
  const algumAgora = ativos(habitos).some((h) => h.ofensiva.mantidaHoje);
  const mantidaAgora = algumAgora || (g.ofensiva.mantidaHoje && !algumAntes);
  const todosComMeta = (lista: Habito[]) => ativos(lista).length > 0 && ativos(lista).every((h) => h.bateuMeta);
  const metaAntes = todosComMeta(base.habitos);
  const metaAgora = todosComMeta(habitos) === metaAntes ? g.bateuMeta : todosComMeta(habitos);
  const estadoGeral = (manteve: boolean, meta: boolean): EstadoDoDia =>
    meta && manteve ? "metaBatida" : manteve ? "ofensivaMantida" : "pendente";
  const antes = estadoGeral(g.ofensiva.mantidaHoje, g.bateuMeta);
  const depois = estadoGeral(mantidaAgora, metaAgora);

  return {
    ...base,
    itens,
    habitos,
    geral: {
      ...g,
      bateuMeta: metaAgora,
      ...ajustarOfensiva(g.ofensiva, g.recordes, mantidaAgora),
      ...trocarHoje(g.historico, g.semana, base.hoje, antes, depois),
    },
  };
}
