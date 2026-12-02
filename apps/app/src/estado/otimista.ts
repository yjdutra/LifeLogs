import type {
  CalendarioDeOfensiva,
  Dados,
  DataCivil,
  EstadoDoDia,
  Habito,
  OfensivaResumo,
  SemanaResumo,
  StatusDoItem,
} from "@/dados/tipos";
import { indiceNaSemana } from "@/lib/datas";
import { resumirDia } from "@/logica/progresso";
import type { NivelDificuldade } from "@/tema/tokens";

/**
 * Atualização otimista (interface.md, regra de ouro): o app mostra na hora o efeito de um
 * toque e depois vale o que o servidor devolver. Nada aqui é a regra oficial: o domínio
 * decide pontos, ofensiva, meta e semana. A vista = dados do servidor + o que foi tocado
 * localmente; desfazer é só tirar o toque local.
 *
 * Cada toque confirmado pelo servidor guarda `confirmadoEm`. Quando chega uma base buscada
 * DEPOIS disso (`Dados.carregadoEm >= confirmadoEm`), o toque já está nela e sai da conta;
 * assim o otimista é substituído pela resposta sem contar duas vezes.
 */

export interface RegistroAvulsoLocal {
  /** Id local (o do servidor chega depois, em `servidorId`). */
  id: string;
  /** Dia do registro: só conta enquanto este for o `hoje` dos dados. */
  data: DataCivil;
  habitoId: string;
  nivel: NivelDificuldade;
  /** Com sinal: o desfazer de um registro já na base entra como negativo. */
  pontos: number;
  descricao?: string;
  servidorId?: string;
  confirmadoEm?: number;
}

export interface EstadoLocal {
  /** Status tocado por ocorrência (`Item.chave`). */
  status: Readonly<Record<string, StatusDoItem>>;
  /** Quando o servidor confirmou o toque de cada ocorrência (`Date.now()`). */
  confirmados?: Readonly<Record<string, number>>;
  avulsos: readonly RegistroAvulsoLocal[];
}

export const ESTADO_LOCAL_VAZIO: EstadoLocal = { status: {}, avulsos: [] };

/** A chave de uma ocorrência, no formato do `key` da API: `itemId:dataOriginal`. */
export const chaveDaOcorrencia = (itemId: string, dataOriginal: DataCivil): string => `${itemId}:${dataOriginal}`;

/** O toque confirmado já veio na base? */
const jaNaBase = (base: Dados, confirmadoEm: number | undefined): boolean =>
  confirmadoEm !== undefined && base.carregadoEm !== undefined && base.carregadoEm >= confirmadoEm;

/** Tira os toques que a base já contém (para a vista e para não crescer sem fim). */
export function podar(base: Dados, local: EstadoLocal): EstadoLocal {
  const confirmados = local.confirmados ?? {};
  const vencidos = Object.keys(local.status).filter((k) => jaNaBase(base, confirmados[k]));
  const avulsos = local.avulsos.filter((a) => !jaNaBase(base, a.confirmadoEm));
  if (vencidos.length === 0 && avulsos.length === local.avulsos.length) return local;
  const status = { ...local.status };
  const conf = { ...confirmados };
  for (const k of vencidos) {
    delete status[k];
    delete conf[k];
  }
  return { status, confirmados: conf, avulsos };
}

/**
 * Os dois níveis estimados de uma soma de pontos (regra do domínio, só para o otimista):
 * ≥ 1 ponto mantém a ofensiva, pontos ≥ meta batem a meta. É o único lugar do app que
 * tira os níveis dos pontos; o resto lê `ofensiva.mantidaHoje` e `bateuMeta`, e o
 * valor que a API devolver substitui esta estimativa.
 */
export function estimarNiveis(pontos: number, meta: number): { mantida: boolean; bateuMeta: boolean } {
  return { mantida: pontos > 0, bateuMeta: pontos >= meta };
}

/** Só "concluída" e "fui" pontuam. */
export const statusPontua = (s: StatusDoItem): boolean => s === "concluida" || s === "fui";

/** Pontos que o toque local soma (ou tira) de cada hábito. */
export function deltaPorHabito(base: Dados, local: EstadoLocal): Map<string, number> {
  const delta = new Map<string, number>();
  const somar = (id: string, n: number) => delta.set(id, (delta.get(id) ?? 0) + n);
  for (const item of base.itens) {
    const novo = local.status[item.chave];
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

function trocarHoje(
  semana: SemanaResumo,
  hoje: string,
  antes: EstadoDoDia,
  depois: EstadoDoDia,
  /** Dia de folga não entra no "x de y dias com meta" da semana. */
  contaNaSemana = true,
): SemanaResumo {
  if (antes === depois) return semana;
  const metaDelta = Number(depois === "metaBatida") - Number(antes === "metaBatida");
  const i = indiceNaSemana(hoje);
  return {
    ...semana,
    estados: semana.estados.map((e, j) => (j === i ? depois : e)),
    diasComMeta: semana.diasComMeta + (contaNaSemana ? metaDelta : 0),
  };
}

/**
 * Ofensiva com o toque de hoje: ±1 dia. Ao desmanter, deixa de ser recorde; ao manter,
 * continua como o servidor disse (ele confirma logo depois).
 */
function ajustarOfensiva(o: OfensivaResumo, mantidaAgora: boolean): OfensivaResumo {
  if (o.mantidaHoje === mantidaAgora) return o;
  const dias = Math.max(0, o.dias + (mantidaAgora ? 1 : -1));
  return { ...o, mantidaHoje: mantidaAgora, dias, recorde: mantidaAgora ? o.recorde : false };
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
    ofensiva: ajustarOfensiva(h.ofensiva, niveis.mantida),
    semana: trocarHoje(h.semana, hoje, antes, depois, !h.folgaHoje),
  };
}

/** Os dados como a tela deve mostrar: servidor + toques locais ainda não refletidos nele. */
export function derivar(base: Dados, entrada: EstadoLocal): Dados {
  if (entrada === ESTADO_LOCAL_VAZIO) return base;
  const local = podar(base, entrada);
  const delta = deltaPorHabito(base, local);
  const habitos = base.habitos.map((h) => aplicarPontos(h, delta.get(h.id) ?? 0, base.hoje));
  const itens = base.itens.map((i) => {
    const s = local.status[i.chave];
    return s === undefined || s === i.status ? i : { ...i, status: s };
  });
  const mexeu = habitos.some((h, i) => h !== base.habitos[i]);
  if (!mexeu) return itens.some((i, j) => i !== base.itens[j]) ? { ...base, itens } : base;

  // Geral: mantida com 1 item em qualquer hábito ATIVO hoje (registro num hábito de folga
  // conta para ele, não para o geral); meta quando todos os ativos batem a meta.
  const g = base.geral;
  const ativos = (lista: Habito[]) => lista.filter((h) => !h.folgaHoje);
  // Lê os níveis de cada hábito; se o toque não mexeu no conjunto, vale o que o servidor disse.
  const algumAntes = ativos(base.habitos).some((h) => h.ofensiva.mantidaHoje);
  const algumAgora = ativos(habitos).some((h) => h.ofensiva.mantidaHoje);
  const mantidaAgora = algumAgora === algumAntes ? g.ofensiva.mantidaHoje : algumAgora;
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
      ofensiva: ajustarOfensiva(g.ofensiva, mantidaAgora),
      semana: trocarHoje(g.semana, base.hoje, antes, depois),
      // O resumo do servidor vale até haver toque local; aí, a estimativa até a resposta.
      resumo: resumirDia(habitos),
    },
  };
}

const mantido = (e: EstadoDoDia) => e === "metaBatida" || e === "ofensivaMantida";

/**
 * O mês da tela de ofensiva com o dia de hoje como a vista otimista mostra (o calendário
 * vem do servidor; só o dia de hoje e a ofensiva atual são antecipados).
 */
export function calendarioComHoje(
  c: CalendarioDeOfensiva,
  hoje: DataCivil,
  ofensiva: OfensivaResumo,
  estadoHoje: EstadoDoDia | undefined,
): CalendarioDeOfensiva {
  const dia = c.dias.find((d) => d.data === hoje);
  const ofensivaIgual = ofensiva.dias === c.ofensiva.dias && ofensiva.mantidaHoje === c.ofensiva.mantidaHoje;
  const diaIgual = !dia || !estadoHoje || dia.estado === estadoHoje;
  if (ofensivaIgual && diaIgual) return c;
  const maiorOfensiva = Math.max(c.recordes.maiorOfensiva, ofensiva.dias);
  const comOfensiva: CalendarioDeOfensiva = ofensivaIgual
    ? c
    : {
        ...c,
        ofensiva: { ...ofensiva, recorde: ofensiva.dias > 0 && ofensiva.dias >= maiorOfensiva },
        recordes: { ...c.recordes, maiorOfensiva },
      };
  if (diaIgual || !dia || !estadoHoje) return comOfensiva;
  return {
    ...comOfensiva,
    dias: c.dias.map((d) => (d.data === hoje ? { ...d, estado: estadoHoje } : d)),
    diasComMeta: c.diasComMeta + Number(estadoHoje === "metaBatida") - Number(dia.estado === "metaBatida"),
    diasMantidos: c.diasMantidos + Number(mantido(estadoHoje)) - Number(mantido(dia.estado)),
  };
}
