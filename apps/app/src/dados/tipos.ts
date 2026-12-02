import type { CorHabito, NivelDificuldade } from "@/tema/tokens";

/**
 * Formato dos dados que as telas consomem. Espelha o domínio da API (nomes e estados de
 * apps/api/src/dominio). Quando houver rotas REST, estes tipos passam a vir de
 * packages/shared (schemas Zod) e este arquivo some.
 */

/** "AAAA-MM-DD", no fuso do usuário. */
export type DataCivil = string;

/** Estado do dia no histórico, como `EstadoDoDia` do domínio (dominio/habitos/ofensiva.ts). */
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
}

export interface MesDoHistorico {
  /** "AAAA-MM" */
  mes: string;
  dias: DiaDoHistorico[];
  diasComMeta: number;
  diasMantidos: number;
  /** Melhor mês em dias com meta: mostra o chip "RECORDE". */
  recorde: boolean;
}

export interface OfensivaResumo {
  dias: number;
  mantidaHoje: boolean;
  /** A ofensiva atual é a maior já feita. */
  recorde: boolean;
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
  /** Meta diária em pontos (padrão 4, de 1 a 12). */
  meta: number;
  /** 0 = domingo … 6 = sábado, como no domínio. */
  diasAtivos: number[];
  folgaHoje: boolean;
  pontosHoje: number;
  /**
   * Meta do dia batida (nível 2). Vem do domínio, como `ofensiva.mantidaHoje` (nível 1):
   * a tela lê estes dois campos e nunca os recalcula dos pontos.
   */
  bateuMeta: boolean;
  ofensiva: OfensivaResumo;
  semana: SemanaResumo;
  recordes: Recordes;
  historico: MesDoHistorico[];
  vinculos: VinculoDoHabito[];
}

export interface ResumoGeral {
  ofensiva: OfensivaResumo;
  /** Todos os hábitos ativos hoje bateram a meta (domínio, `calendarioGeral`). */
  bateuMeta: boolean;
  semana: SemanaResumo;
  recordes: Recordes;
  historico: MesDoHistorico[];
}

export type TipoDeItem = "evento" | "atividade";

/** Status de uma ocorrência (dominio/agenda/status.ts) mais "cancelado". */
export type StatusDoItem =
  | "pendente"
  | "concluida"
  | "faltou"
  | "fui"
  | "naoFui"
  | "semRegistro"
  | "cancelado";

/** Um item pode contar para vários hábitos, cada um com a sua dificuldade (2026-12-02). */
export interface VinculoDoItem {
  habitoId: string;
  dificuldade: NivelDificuldade;
  /** Pontos que o domínio dá a este vínculo (o app não calcula). */
  pontos: number;
}

export interface Item {
  id: string;
  tipo: TipoDeItem;
  titulo: string;
  /** Minutos desde 00:00 local; ausente = sem horário (ou dia inteiro). */
  inicio?: number;
  fim?: number;
  diaInteiro?: boolean;
  status: StatusDoItem;
  vinculos: VinculoDoItem[];
  serie: boolean;
  criadoPorIA: boolean;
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
}
