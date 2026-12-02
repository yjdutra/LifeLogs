/**
 * Catálogo do widget de ofensiva (conhecimento/widget-e-icone.md §2.4, §2.5 e §2.7).
 * As artes em si são as SVGs de `artes/`; aqui ficam a tinta, a frase e os pools.
 *
 * Sem imports de propósito: `scripts/gerar-artes.mjs` lê este arquivo direto no Node
 * (remoção de tipos do Node 24) para desenhar a folha de revisão com os mesmos textos.
 */

/** Estado da ofensiva no widget (§2.4). `folga` usa as artes de `ativa`. */
export type EstadoDaOfensiva = "ativa" | "risco" | "comecar" | "folga";

/** Períodos do dia no fuso do usuário (§2.4). */
export type Periodo = "manha" | "tarde" | "noite" | "madrugada";

/** Cor do texto que a arte pede: escura em fundo claro, clara em fundo escuro (§2.6). */
export type Tinta = "escura" | "clara";

export type VarianteChama = "acesa" | "risco" | "apagada";

export interface DadosDaArte {
  tinta: Tinta;
  /** Frase do estado (máx. 24 caracteres, palavra de até 14). A neutra não tem frase própria. */
  frase: string;
}

export const ARTES = {
  "ativa-manha-01": { tinta: "escura", frase: "Começou bem o dia!" },
  "ativa-manha-02": { tinta: "escura", frase: "Chama acesa!" },
  "ativa-manha-03": { tinta: "escura", frase: "Ofensiva garantida!" },
  "ativa-tarde-01": { tinta: "escura", frase: "Ofensiva garantida!" },
  "ativa-tarde-02": { tinta: "escura", frase: "Mandou bem hoje!" },
  "ativa-tarde-03": { tinta: "escura", frase: "Tá pegando fogo!" },
  "ativa-noite-01": { tinta: "clara", frase: "Pode descansar!" },
  "ativa-noite-02": { tinta: "clara", frase: "Dia garantido!" },
  "ativa-noite-03": { tinta: "clara", frase: "Salva! Boa noite!" },
  "risco-manha-01": { tinta: "clara", frase: "Bora começar o dia?" },
  "risco-manha-02": { tinta: "clara", frase: "Um item já basta!" },
  "risco-manha-03": { tinta: "clara", frase: "Sua chama tá esperando" },
  "risco-tarde-01": { tinta: "clara", frase: "Não deixe quebrar!" },
  "risco-tarde-02": { tinta: "clara", frase: "Ainda dá tempo!" },
  "risco-tarde-03": { tinta: "clara", frase: "A tarde tá passando…" },
  "risco-noite-01": { tinta: "clara", frase: "Última chance!" },
  "risco-noite-02": { tinta: "clara", frase: "Salve sua ofensiva!" },
  "risco-noite-03": { tinta: "clara", frase: "Antes da meia-noite!" },
  "risco-madrugada": { tinta: "clara", frase: "Novo dia, nova chama" },
  "comecar-manha": { tinta: "escura", frase: "Acenda sua 1ª chama!" },
  "comecar-tarde": { tinta: "escura", frase: "Bora começar hoje?" },
  "comecar-noite": { tinta: "clara", frase: "Ainda dá pra começar!" },
  neutra: { tinta: "clara", frase: "" },
} as const satisfies Record<string, DadosDaArte>;

export type ArteId = keyof typeof ARTES;

export const IDS_DAS_ARTES = Object.keys(ARTES) as ArteId[];

/** Frase da folga (padrão do tech lead): a arte é uma de `ativa` do período. */
export const FRASE_FOLGA = "Hoje é folga";

type PeriodoDoDia = Exclude<Periodo, "madrugada">;

const ATIVA: Record<PeriodoDoDia, readonly ArteId[]> = {
  manha: ["ativa-manha-01", "ativa-manha-02", "ativa-manha-03"],
  tarde: ["ativa-tarde-01", "ativa-tarde-02", "ativa-tarde-03"],
  noite: ["ativa-noite-01", "ativa-noite-02", "ativa-noite-03"],
};

const RISCO: Record<Periodo, readonly ArteId[]> = {
  manha: ["risco-manha-01", "risco-manha-02", "risco-manha-03"],
  tarde: ["risco-tarde-01", "risco-tarde-02", "risco-tarde-03"],
  noite: ["risco-noite-01", "risco-noite-02", "risco-noite-03"],
  madrugada: ["risco-madrugada"],
};

const COMECAR: Record<PeriodoDoDia, readonly ArteId[]> = {
  manha: ["comecar-manha"],
  tarde: ["comecar-tarde"],
  noite: ["comecar-noite"],
};

/**
 * As artes candidatas de um estado num período. Na madrugada, ativa, começar e folga usam o
 * pool da noite; em risco usa a arte calma própria (§2.4).
 */
export function poolDe(estado: EstadoDaOfensiva, periodo: Periodo): readonly ArteId[] {
  if (estado === "risco") return RISCO[periodo];
  const p: PeriodoDoDia = periodo === "madrugada" ? "noite" : periodo;
  return estado === "comecar" ? COMECAR[p] : ATIVA[p];
}

export const COR_ESCURA = "#1B1B22";
export const COR_CLARA = "#FFFFFF";

export interface AparenciaDoTexto {
  numero: string;
  frase: string;
  chama: VarianteChama;
}

/** Cores do número e da frase e a variante da chama (§2.4, §2.5 e §2.6). */
export function aparenciaDoTexto(estado: EstadoDaOfensiva, tinta: Tinta): AparenciaDoTexto {
  const frase = tinta === "escura" ? COR_ESCURA : COR_CLARA;
  if (estado === "ativa") return { numero: tinta === "escura" ? "#C2410C" : "#FF8A1F", frase, chama: "acesa" };
  if (estado === "risco") return { numero: COR_CLARA, frase: COR_CLARA, chama: "risco" };
  return { numero: frase, frase, chama: "apagada" };
}

/** A frase que aparece no widget para o estado e a arte. */
export function fraseDe(estado: EstadoDaOfensiva, arte: ArteId): string {
  return estado === "folga" ? FRASE_FOLGA : ARTES[arte].frase;
}
