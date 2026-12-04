import type { CorHabito, NivelDificuldade } from "@/tema/tokens";

/**
 * Formato dos dados que as telas consomem (nomes em português). O contrato da API mora em
 * `@lifelogs/shared` e vira isto em `api/contrato.ts`; as telas não conhecem a fronteira em
 * inglês. Números e níveis (pontos, ofensiva, meta, semana, recordes) vêm prontos do
 * servidor; só o otimista (estado/otimista.ts) os antecipa por um instante.
 */

/** "AAAA-MM-DD", no fuso do usuário. */
export type DataCivil = string;

/** Estado do dia no histórico (`dayState` da API). */
export type EstadoDoDia =
  | "metaBatida"
  | "ofensivaMantida"
  | "pendente"
  | "nada"
  | "inativo"
  | "antesDoInicio"
  | "futuro";

export type FormaMascote = "polvo" | "flor" | "fantasma" | "gota" | "triangulo" | "quadrado";
export type ExpressaoMascote = "neutra" | "feliz" | "sonolenta";

export interface MascoteInfo {
  forma: FormaMascote;
  cor: CorHabito;
}

export interface DiaDoHistorico {
  data: DataCivil;
  estado: EstadoDoDia;
  /** Pontos do dia (só no calendário de um hábito). */
  pontos?: number;
}

export interface OfensivaResumo {
  dias: number;
  mantidaHoje: boolean;
  /** A ofensiva atual é a maior já feita. */
  recorde: boolean;
  /** Tem ofensiva, hoje é dia ativo e ainda não houve registro. */
  emRisco?: boolean;
}

export interface SemanaResumo {
  /** Segunda a domingo. */
  estados: EstadoDoDia[];
  diasComMeta: number;
  diasAtivos: number;
}

export interface Recordes {
  maiorOfensiva: number;
  melhorSemana: { diasComMeta: number; diasAtivos: number } | null;
}

/** "O que conta para este hábito" (`GET /habits/:id`, `links`). */
export interface VinculoDoHabito {
  id: string;
  titulo: string;
  dificuldade: NivelDificuldade;
  serie: boolean;
}

export interface Habito {
  id: string;
  nome: string;
  mascote: MascoteInfo;
  /** Meta diária em pontos (padrão 4; a UI deixa de 1 a 12). */
  meta: number;
  /** 0 = domingo … 6 = sábado. */
  diasAtivos: number[];
  folgaHoje: boolean;
  pontosHoje: number;
  /**
   * Meta do dia batida (nível 2). Vem do servidor, como `ofensiva.mantidaHoje` (nível 1):
   * a tela lê estes dois campos e nunca os recalcula dos pontos.
   */
  bateuMeta: boolean;
  ofensiva: OfensivaResumo;
  semana: SemanaResumo;
}

/** O resumo do cabeçalho de Hoje (`summary` de `GET /today`). */
export interface ResumoDoDia {
  /** 0 a 1. */
  progresso: number;
  ativos: number;
  comOfensiva: number;
  comMeta: number;
  todosDeFolga: boolean;
}

export interface ResumoGeral {
  ofensiva: OfensivaResumo;
  /** Todos os hábitos ativos hoje bateram a meta. */
  bateuMeta: boolean;
  semana: SemanaResumo;
  resumo: ResumoDoDia;
}

/** Um mês da tela de ofensiva (`GET /habits/:id/calendar` ou `GET /streak`). */
export interface CalendarioDeOfensiva {
  /** "AAAA-MM" */
  mes: string;
  hoje: DataCivil;
  dias: DiaDoHistorico[];
  diasComMeta: number;
  diasMantidos: number;
  /** Melhor mês em dias com meta: chip "RECORDE". */
  recordeDoMes: boolean;
  ofensiva: OfensivaResumo;
  recordes: Recordes;
}

export type TipoDeItem = "evento" | "atividade";

/** Status de uma ocorrência (`occurrenceStatus` da API) mais "cancelado". */
export type StatusDoItem =
  | "pendente"
  | "concluida"
  | "faltou"
  | "fui"
  | "naoFui"
  | "semRegistro"
  | "cancelado";

/** Um item pode contar para vários hábitos, cada um com a sua dificuldade. */
export interface VinculoDoItem {
  habitoId: string;
  dificuldade: NivelDificuldade;
  /** Pontos que o servidor dá a este vínculo (o app não calcula). */
  pontos: number;
}

export type FimDaSerie =
  | { tipo: "nunca" }
  | { tipo: "ate"; data: DataCivil }
  | { tipo: "vezes"; vezes: number };

/** "Última" semana do mês = -1. */
export type SemanaDoMes = 1 | 2 | 3 | 4 | 5 | -1;

/** Regra de repetição. Dias: 0 = domingo … 6 = sábado. */
export type RegraDeRecorrencia =
  | { frequencia: "diaria"; intervalo: number; fim: FimDaSerie }
  | { frequencia: "semanal"; intervalo: number; diasDaSemana: number[]; fim: FimDaSerie }
  | { frequencia: "mensalDia"; intervalo: number; diaDoMes: number; fim: FimDaSerie }
  | {
      frequencia: "mensalSemana";
      intervalo: number;
      semanaDoMes: SemanaDoMes;
      diaDaSemana: number;
      fim: FimDaSerie;
    };

/**
 * Uma OCORRÊNCIA de um item (numa série, o `id` se repete; a ocorrência é `id` +
 * `dataOriginal`, e `chave` junta os dois, como o `key` da API).
 */
export interface Item {
  /** Id do item (a série inteira). */
  id: string;
  /** `itemId:dataOriginal`: identifica a ocorrência (toque, lista, folha). */
  chave: string;
  /** A data que a regra dá; não muda quando a ocorrência é movida. */
  dataOriginal: DataCivil;
  /** Onde a ocorrência cai. */
  data: DataCivil;
  tipo: TipoDeItem;
  titulo: string;
  descricao?: string;
  /** Regra da série (para editar). Ausente/nula: item único. */
  regra?: RegraDeRecorrencia | null;
  /** Minutos desde 00:00 local; ausente = sem horário (ou dia inteiro). */
  inicio?: number;
  fim?: number;
  diaInteiro?: boolean;
  status: StatusDoItem;
  vinculos: VinculoDoItem[];
  serie: boolean;
  /** Ocorrência movida ("só esta"). */
  movida?: boolean;
  criadoPorIA: boolean;
  /** Lembrete: minutos antes do início (0 = na hora); `null`/ausente = sem lembrete. */
  lembrete?: number | null;
  pendenteSync?: boolean;
}

export interface PendenciasDeOntem {
  checkInsPendentes: number;
  faltaram: number;
}

export interface Dados {
  /** Dia de hoje no fuso do usuário. Os itens de `itens` são as ocorrências deste dia. */
  hoje: DataCivil;
  /** Minutos desde 00:00 no fuso do usuário, para a linha do "agora". */
  agoraMinutos: number;
  habitos: Habito[];
  geral: ResumoGeral;
  itens: Item[];
  ontem: PendenciasDeOntem | null;
  /**
   * `Date.now()` de quando a busca destes dados COMEÇOU. Um toque confirmado pelo servidor
   * antes disso já está aqui, e o otimista dele sai de cena (estado/otimista.ts).
   */
  carregadoEm?: number;
}

/** Marcador do CalendarioMes da Agenda, por data (`GET /agenda/month`). Data ausente = sem itens. */
export type MarcadorDoDia = "feito" | "semRegistro" | "faltou" | "temItens";

/** Um dia da Agenda (`GET /agenda/day`). */
export interface DiaDaAgenda {
  data: DataCivil;
  hoje: DataCivil;
  itens: Item[];
  total: number;
  resolvidos: number;
}
