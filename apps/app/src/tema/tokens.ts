import type { TextStyle, ViewStyle } from "react-native";

/**
 * Tokens visuais (conhecimento/interface.md §7). Os hex do escuro foram estimados de um
 * print do OpenBot; quando houver o tema real, ajustar só aqui.
 */

export type Esquema = "claro" | "escuro";
export type NivelDificuldade = "facil" | "media" | "dificil";

export interface Cores {
  fundo: string;
  superficie: string;
  superficieElevada: string;
  borda: string;
  texto: string;
  textoSecundario: string;
  /** Texto de menor destaque; passa AA (4,5) como texto em fundo e superfície. */
  textoTerciario: string;
  /** Cinza decorativo de "desligado" (chama apagada, traço de folga). Nunca para texto. */
  apagado: string;
  acento: string;
  acentoSuave: string;
  sobreAcento: string;
  fogo: string;
  /** Texto e ícone sobre fogo cheio (dia de meta, chip "RECORDE", bolinha de meta). */
  sobreFogo: string;
  fogoGradiente: readonly [string, string];
  /** Texto sobre o gradiente de fogo (faixa do calendário), escuro nos dois temas. */
  sobreGradiente: string;
  fogoSuave: string;
  sucesso: string;
  sucessoSuave: string;
  perigo: string;
  perigoSuave: string;
  chipFundo: string;
  chipTexto: string;
  dificuldade: Record<NivelDificuldade, { cor: string; suave: string }>;
}

const fogoGradiente = ["#FFC83D", "#FF5A1F"] as const;

export const coresEscuro: Cores = {
  fundo: "#0F0F10",
  superficie: "#1A1A1B",
  superficieElevada: "#232325",
  borda: "#2C2C2F",
  texto: "#F4F4F5",
  textoSecundario: "#A1A1AA",
  textoTerciario: "#929299",
  apagado: "#6B6B73",
  acento: "#B794F6",
  acentoSuave: "#2D2540",
  sobreAcento: "#160F24",
  fogo: "#FF8A1F",
  sobreFogo: "#2A1406",
  fogoGradiente,
  sobreGradiente: "#2A1406",
  fogoSuave: "#3A2414",
  sucesso: "#4ADE80",
  sucessoSuave: "#16301F",
  perigo: "#F87171",
  perigoSuave: "#3A1A1C",
  chipFundo: "#2A2A2D",
  chipTexto: "#C4C4CC",
  dificuldade: {
    facil: { cor: "#5EEAD4", suave: "#15302C" },
    media: { cor: "#FCD34D", suave: "#3A3014" },
    dificil: { cor: "#FB7185", suave: "#3A1820" },
  },
};

export const coresClaro: Cores = {
  fundo: "#F5F5F7",
  superficie: "#FFFFFF",
  superficieElevada: "#FFFFFF",
  borda: "#E4E4E7",
  texto: "#18181B",
  textoSecundario: "#52525B",
  textoTerciario: "#6B6B73",
  apagado: "#A1A1AA",
  acento: "#7C3AED",
  acentoSuave: "#EDE7FE",
  sobreAcento: "#FFFFFF",
  fogo: "#C2410C",
  sobreFogo: "#FFFFFF",
  fogoGradiente,
  sobreGradiente: "#2A1406",
  fogoSuave: "#FFF0E2",
  sucesso: "#157A3A",
  sucessoSuave: "#E3F6EA",
  perigo: "#DC2626",
  perigoSuave: "#FDE8E8",
  chipFundo: "#F0F0F2",
  chipTexto: "#52525B",
  dificuldade: {
    facil: { cor: "#0D9488", suave: "#E0F7F4" },
    media: { cor: "#B7791F", suave: "#FDF3DA" },
    dificil: { cor: "#E11D48", suave: "#FDE6EB" },
  },
};

/** Cores de hábito e mascote: as mesmas nos dois temas (§7.1). */
export const coresHabito = {
  laranja: "#FF8A1F",
  amarelo: "#FFC83D",
  ciano: "#3CC8F0",
  verde: "#34D399",
  vermelho: "#F4473B",
  roxo: "#A78BFA",
  rosa: "#F472B6",
  azul: "#5B8CFF",
} as const;

export type CorHabito = keyof typeof coresHabito;
export const NOMES_CORES_HABITO = Object.keys(coresHabito) as CorHabito[];

/** Inter carregada por peso (no React Native cada peso é uma família). */
export const fontes = {
  400: "Inter_400Regular",
  500: "Inter_500Medium",
  600: "Inter_600SemiBold",
  700: "Inter_700Bold",
  800: "Inter_800ExtraBold",
} as const;

export type VarianteTexto =
  | "numeroGigante"
  | "numeroGrande"
  | "titulo"
  | "secao"
  | "corpo"
  | "corpoForte"
  | "legenda"
  | "micro";

export const tipografia: Record<VarianteTexto, TextStyle> = {
  numeroGigante: { fontSize: 64, lineHeight: 64, letterSpacing: -1.5, fontFamily: fontes[800] },
  numeroGrande: { fontSize: 34, lineHeight: 38, fontFamily: fontes[800] },
  titulo: { fontSize: 22, lineHeight: 28, fontFamily: fontes[700] },
  secao: { fontSize: 17, lineHeight: 22, fontFamily: fontes[600] },
  corpo: { fontSize: 15, lineHeight: 21, fontFamily: fontes[400] },
  corpoForte: { fontSize: 15, lineHeight: 21, fontFamily: fontes[600] },
  legenda: { fontSize: 13, lineHeight: 18, fontFamily: fontes[500] },
  micro: { fontSize: 11, lineHeight: 14, fontFamily: fontes[600] },
};

export const raio = { xs: 6, sm: 10, md: 16, lg: 24, widget: 20, pill: 999 } as const;

export const espaco = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  margem: 16,
  entreCards: 12,
  paddingCard: 16,
} as const;

/** No escuro não há sombra: a elevação vem da cor + borda de 1 px (§7.3). */
export function sombras(esquema: Esquema): { card: ViewStyle; folha: ViewStyle } {
  if (esquema === "escuro") return { card: {}, folha: {} };
  return {
    card: {
      boxShadow: "0px 1px 2px rgba(16,16,20,0.06), 0px 4px 16px rgba(16,16,20,0.05)",
      elevation: 1,
    },
    folha: { boxShadow: "0px -8px 24px rgba(0,0,0,0.12)", elevation: 4 },
  };
}

export const movimento = { rapido: 120, padrao: 220, celebracao: 1200 } as const;

/** Área mínima de toque (§4). */
export const TOQUE_MINIMO = 48;
