/**
 * DADOS DE EXEMPLO. Só para testes e para a flag de desenvolvimento
 * `EXPO_PUBLIC_DADOS_EXEMPLO=1` (api/local.ts); o build de produção nunca os carrega.
 * Os números (pontos, ofensivas, contagens do mês) são inventados: na versão real todos
 * vêm calculados pelo servidor.
 * O exemplo é ancorado no dia que o relógio der (`exemploDoDia`): o histórico termina
 * hoje e o resto do mês fica "futuro". `dadosDeExemplo` é o dia fixo dos testes:
 * quarta, 2 de dezembro de 2026, 14:10.
 */
import { datasDoMes, diaDaSemana, indiceNaSemana, mesDe, somarDias, somarMeses } from "@/lib/datas";
import { resumirDia } from "@/logica/progresso";

import type {
  CalendarioDeOfensiva,
  Dados,
  DataCivil,
  DiaDoHistorico,
  EstadoDoDia,
  Habito,
  Item,
  OfensivaResumo,
  Recordes,
  SemanaResumo,
  VinculoDoHabito,
} from "./tipos";

/** Um mês do histórico de exemplo (o servidor manda um mês por vez no calendário). */
export interface MesDoHistorico {
  /** "AAAA-MM" */
  mes: string;
  dias: DiaDoHistorico[];
  diasComMeta: number;
  diasMantidos: number;
  recorde: boolean;
}

/** O que o exemplo sabe além de `Dados`: histórico, recordes e vínculos de cada escopo. */
export interface ExtrasDoExemplo {
  ofensiva: OfensivaResumo;
  historico: MesDoHistorico[];
  recordes: Recordes;
  vinculos: VinculoDoHabito[];
}

type HabitoDeExemplo = Habito & Omit<ExtrasDoExemplo, "ofensiva">;

const CODIGOS: Record<string, EstadoDoDia> = {
  M: "metaBatida",
  o: "ofensivaMantida",
  x: "nada",
  "-": "inativo",
  p: "pendente",
  f: "futuro",
  a: "antesDoInicio",
};

const TODOS_OS_DIAS = [0, 1, 2, 3, 4, 5, 6] as const;

/**
 * Histórico a partir de códigos, um por dia (M meta · o mantida · x nada · - folga ·
 * p pendente · a antes do início). `diasAtivos` recebe os códigos só dos dias ativos,
 * o último sendo o dia ativo mais recente até hoje; os outros dias viram "-". Antes do
 * primeiro código, "antes do início"; depois de hoje, "futuro". Só para o exemplo.
 */
function historico(
  hoje: DataCivil,
  codigos: string,
  opcoes: { diasAtivos?: readonly number[]; mesRecorde?: number } = {},
): MesDoHistorico[] {
  const ativos = opcoes.diasAtivos ?? TODOS_OS_DIAS;
  const porData = new Map<DataCivil, string>();
  let i = codigos.length - 1;
  let data = hoje;
  for (; i >= 0; data = somarDias(data, -1)) {
    if (!ativos.includes(diaDaSemana(data))) porData.set(data, "-");
    else porData.set(data, codigos[i--] ?? "a");
  }
  const primeira = somarDias(data, 1);
  const meses: MesDoHistorico[] = [];
  for (let mes = mesDe(primeira); mes <= mesDe(hoje); mes = somarMeses(mes, 1)) {
    const dias: DiaDoHistorico[] = datasDoMes(mes).map((d) => ({
      data: d,
      estado: d > hoje ? "futuro" : d < primeira ? "antesDoInicio" : (CODIGOS[porData.get(d) ?? "a"] ?? "nada"),
    }));
    meses.push({
      mes,
      dias,
      diasComMeta: dias.filter((d) => d.estado === "metaBatida").length,
      diasMantidos: dias.filter((d) => d.estado === "metaBatida" || d.estado === "ofensivaMantida").length,
      recorde: opcoes.mesRecorde !== undefined && mes === somarMeses(mesDe(hoje), opcoes.mesRecorde),
    });
  }
  return meses;
}

/**
 * A semana de hoje (seg a dom) tirada do histórico. Como `semana` do domínio
 * (dominio/habitos/ofensiva.ts): o "y" de "x de y" são os dias ativos da semana inteira
 * (a partir do início do hábito) e o "x", os dias ativos com meta. Só para o exemplo.
 */
function semanaDe(hoje: DataCivil, hist: MesDoHistorico[], diasAtivos: readonly number[]): SemanaResumo {
  const segunda = somarDias(hoje, -indiceNaSemana(hoje));
  const todos = new Map(hist.flatMap((m) => m.dias.map((d) => [d.data, d.estado])));
  const datas = Array.from({ length: 7 }, (_, i) => somarDias(segunda, i));
  const estados = datas.map((d): EstadoDoDia => todos.get(d) ?? "futuro");
  const ativo = (d: DataCivil, i: number) =>
    diasAtivos.includes(diaDaSemana(d)) && estados[i] !== "antesDoInicio";
  return {
    estados,
    diasComMeta: datas.filter((d, i) => ativo(d, i) && estados[i] === "metaBatida").length,
    diasAtivos: datas.filter(ativo).length,
  };
}

function habito(hoje: DataCivil, h: Omit<HabitoDeExemplo, "semana" | "folgaHoje">): HabitoDeExemplo {
  return {
    ...h,
    folgaHoje: !h.diasAtivos.includes(diaDaSemana(hoje)),
    semana: semanaDe(hoje, h.historico, h.diasAtivos),
  };
}

// Carreira: só seg, ter, qui e sex; os códigos são só dos dias ativos.
const CODIGOS_CARREIRA = "MoMMoMoMMMxooMMooo";

type ItemDeExemplo = Omit<Item, "chave" | "dataOriginal" | "data">;

/** Os dados de exemplo e os extras de cada escopo ("geral" ou o id do hábito). */
export function exemploCompleto(hoje: DataCivil, agoraMinutos: number): { dados: Dados; extras: Map<string, ExtrasDoExemplo> } {
  const bruto = montar(hoje);
  const extras = new Map<string, ExtrasDoExemplo>();
  extras.set("geral", { ...bruto.geral, vinculos: [] });
  const habitos = bruto.habitos.map(({ historico: h, recordes, vinculos, ...resto }) => {
    extras.set(resto.id, { ofensiva: resto.ofensiva, historico: h, recordes, vinculos });
    return resto;
  });
  const dados: Dados = {
    hoje,
    agoraMinutos,
    ontem: bruto.ontem,
    habitos,
    geral: {
      ofensiva: bruto.geral.ofensiva,
      bateuMeta: bruto.geral.bateuMeta,
      semana: bruto.geral.semana,
      resumo: resumirDia(habitos),
    },
    itens: bruto.itens.map((i) => ({ ...i, chave: `${i.id}:${hoje}`, dataOriginal: hoje, data: hoje })),
  };
  return { dados, extras };
}

/** Os dados de exemplo ancorados em `hoje`, com a linha do "agora" em `agoraMinutos`. */
export function exemploDoDia(hoje: DataCivil, agoraMinutos: number): Dados {
  return exemploCompleto(hoje, agoraMinutos).dados;
}

/** Um mês do calendário de ofensiva de exemplo, como `GET /habits/:id/calendar` ou `/streak`. */
export function calendarioDeExemplo(hoje: DataCivil, escopo: string, mes: string): CalendarioDeOfensiva | null {
  const e = exemploCompleto(hoje, 0).extras.get(escopo);
  if (!e) return null;
  const doMes = e.historico.find((m) => m.mes === mes);
  return {
    mes,
    hoje,
    dias: doMes?.dias ?? datasDoMes(mes).map((d) => ({ data: d, estado: d > hoje ? "futuro" : "antesDoInicio" })),
    diasComMeta: doMes?.diasComMeta ?? 0,
    diasMantidos: doMes?.diasMantidos ?? 0,
    recordeDoMes: doMes?.recorde ?? false,
    ofensiva: e.ofensiva,
    recordes: e.recordes,
  };
}

interface Bruto {
  ontem: Dados["ontem"];
  geral: Omit<ExtrasDoExemplo, "vinculos"> & { bateuMeta: boolean; semana: SemanaResumo };
  habitos: HabitoDeExemplo[];
  itens: ItemDeExemplo[];
}

function montar(hoje: DataCivil): Bruto {
  const carreiraAtiva = [1, 2, 4, 5].includes(diaDaSemana(hoje));
  const historicoGeral = historico(
    hoje,
    "oMoMoxMoooMMoooMoMoooMoMoooMxoo" + "oMoooMooMoooMoooMoooMooooMoooM" + "Mo",
    { mesRecorde: -1 },
  );
  return {
    ontem: { checkInsPendentes: 1, faltaram: 2 },
    geral: {
      ofensiva: { dias: 34, mantidaHoje: true, recorde: true },
      bateuMeta: false,
      semana: semanaDe(hoje, historicoGeral, TODOS_OS_DIAS),
      recordes: { maiorOfensiva: 34, melhorSemana: { diasComMeta: 3, diasAtivos: 7 } },
      historico: historicoGeral,
    },
    habitos: [
      habito(hoje, {
        id: "h-ingles",
        nome: "Inglês",
        mascote: { forma: "polvo", cor: "azul" },
        meta: 4,
        diasAtivos: [...TODOS_OS_DIAS],
        pontosHoje: 3,
        bateuMeta: false,
        ofensiva: { dias: 12, mantidaHoje: true, recorde: false },
        recordes: { maiorOfensiva: 21, melhorSemana: { diasComMeta: 6, diasAtivos: 7 } },
        historico: historico(
          hoje,
          "MoMxMMoMMxoMMMoMM" + "MMoMMMoxMMMoMMMMoMMxMMMoMMMMoM" + "Mo",
          { mesRecorde: -1 },
        ),
        vinculos: [
          { id: "v-duolingo", titulo: "Duolingo", dificuldade: "facil", serie: true },
          { id: "v-conversacao", titulo: "Aula de conversação", dificuldade: "media", serie: true },
          { id: "v-podcast-ingles", titulo: "Podcast em inglês na caminhada", dificuldade: "facil", serie: false },
          { id: "v-flashcards", titulo: "Revisar flashcards", dificuldade: "facil", serie: false },
        ],
      }),
      habito(hoje, {
        id: "h-saude",
        nome: "Saúde",
        mascote: { forma: "gota", cor: "verde" },
        meta: 4,
        diasAtivos: [...TODOS_OS_DIAS],
        pontosHoje: 0,
        bateuMeta: false,
        ofensiva: { dias: 4, mantidaHoje: false, recorde: false },
        recordes: { maiorOfensiva: 9, melhorSemana: { diasComMeta: 4, diasAtivos: 7 } },
        historico: historico(hoje, "oMxMoMMxoMoxMMoMMoMxoMMoMoxMoM" + "op"),
        vinculos: [
          { id: "v-academia", titulo: "Academia", dificuldade: "dificil", serie: true },
          { id: "v-alongamento", titulo: "Alongamento", dificuldade: "facil", serie: true },
          { id: "v-podcast-saude", titulo: "Podcast em inglês na caminhada", dificuldade: "media", serie: false },
        ],
      }),
      habito(hoje, {
        id: "h-leitura",
        nome: "Leitura",
        mascote: { forma: "fantasma", cor: "ciano" },
        meta: 3,
        diasAtivos: [...TODOS_OS_DIAS],
        pontosHoje: 4,
        bateuMeta: true,
        ofensiva: { dias: 16, mantidaHoje: true, recorde: true },
        recordes: { maiorOfensiva: 16, melhorSemana: { diasComMeta: 7, diasAtivos: 7 } },
        historico: historico(hoje, "MMMoMxMMoMMMoMMxMMMMMMMoMMMMMM" + "MM", { mesRecorde: -1 }),
        vinculos: [{ id: "v-ler", titulo: "Ler 20 páginas", dificuldade: "dificil", serie: true }],
      }),
      habito(hoje, {
        id: "h-carreira",
        nome: "Carreira",
        mascote: { forma: "triangulo", cor: "amarelo" },
        meta: 4,
        diasAtivos: [1, 2, 4, 5],
        pontosHoje: 0,
        bateuMeta: false,
        ofensiva: { dias: 7, mantidaHoje: false, recorde: false },
        recordes: { maiorOfensiva: 14, melhorSemana: { diasComMeta: 3, diasAtivos: 4 } },
        historico: historico(hoje, CODIGOS_CARREIRA + (carreiraAtiva ? "p" : ""), { diasAtivos: [1, 2, 4, 5] }),
        vinculos: [{ id: "v-candidaturas", titulo: "3 candidaturas", dificuldade: "media", serie: false }],
      }),
    ],
    itens: [
      {
        id: "i-duolingo",
        tipo: "atividade",
        titulo: "Duolingo",
        inicio: 8 * 60,
        status: "concluida",
        vinculos: [{ habitoId: "h-ingles", dificuldade: "facil", pontos: 1 }],
        serie: true,
        regra: { frequencia: "diaria", intervalo: 1, fim: { tipo: "nunca" } },
        criadoPorIA: false,
      },
      {
        id: "i-mentoria",
        tipo: "evento",
        titulo: "Mentoria",
        inicio: 10 * 60,
        fim: 11 * 60,
        status: "fui",
        vinculos: [],
        serie: false,
        criadoPorIA: true,
      },
      {
        id: "i-alongamento",
        tipo: "atividade",
        titulo: "Alongamento",
        inicio: 11 * 60,
        status: "pendente",
        vinculos: [{ habitoId: "h-saude", dificuldade: "facil", pontos: 1 }],
        serie: true,
        regra: { frequencia: "diaria", intervalo: 1, fim: { tipo: "nunca" } },
        criadoPorIA: false,
      },
      {
        id: "i-conversacao",
        tipo: "atividade",
        titulo: "Aula de conversação",
        inicio: 12 * 60 + 30,
        status: "concluida",
        vinculos: [{ habitoId: "h-ingles", dificuldade: "media", pontos: 2 }],
        serie: true,
        regra: { frequencia: "semanal", intervalo: 1, diasDaSemana: [diaDaSemana(hoje)], fim: { tipo: "nunca" } },
        criadoPorIA: false,
      },
      {
        id: "i-podcast",
        tipo: "atividade",
        titulo: "Podcast em inglês na caminhada",
        inicio: 15 * 60,
        status: "pendente",
        vinculos: [
          { habitoId: "h-ingles", dificuldade: "facil", pontos: 1 },
          { habitoId: "h-saude", dificuldade: "media", pontos: 2 },
        ],
        serie: false,
        criadoPorIA: true,
      },
      {
        id: "i-academia",
        tipo: "evento",
        titulo: "Academia",
        inicio: 18 * 60,
        fim: 19 * 60,
        status: "pendente",
        vinculos: [{ habitoId: "h-saude", dificuldade: "dificil", pontos: 3 }],
        serie: true,
        regra: { frequencia: "semanal", intervalo: 1, diasDaSemana: [1, 3, 5], fim: { tipo: "nunca" } },
        criadoPorIA: false,
      },
      {
        id: "i-leitura",
        tipo: "atividade",
        titulo: "Ler 20 páginas",
        status: "concluida",
        vinculos: [{ habitoId: "h-leitura", dificuldade: "dificil", pontos: 3 }],
        serie: true,
        regra: { frequencia: "diaria", intervalo: 1, fim: { tipo: "nunca" } },
        criadoPorIA: false,
      },
      {
        id: "i-flashcards",
        tipo: "atividade",
        titulo: "Revisar flashcards",
        status: "pendente",
        vinculos: [{ habitoId: "h-ingles", dificuldade: "facil", pontos: 1 }],
        serie: false,
        criadoPorIA: false,
        pendenteSync: true,
      },
      {
        id: "i-mercado",
        tipo: "atividade",
        titulo: "Comprar presente da Ana",
        status: "pendente",
        vinculos: [],
        serie: false,
        criadoPorIA: false,
      },
    ],
  };
}

/** O dia fixo dos testes: quarta, 2 de dezembro de 2026, 14:10. */
export const dadosDeExemplo: Dados = exemploDoDia("2026-12-02", 14 * 60 + 10);

/** Os extras do dia fixo dos testes (histórico, recordes e vínculos por escopo). */
export const extrasDeExemplo = exemploCompleto("2026-12-02", 14 * 60 + 10).extras;
