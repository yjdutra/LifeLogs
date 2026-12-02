import type { PedidoDeHabito } from "@/api/contrato";
import type { FormaMascote, Habito } from "@/dados/tipos";
import { PONTOS_DO_NIVEL } from "@/logica/dificuldade";
import type { CorHabito } from "@/tema/tokens";

/**
 * Novo / editar hábito (§3.11): estado, validação, passo da meta e a dica do que fecha a meta.
 * A API aceita meta de 1 a 99; a UI fica em 1–12. O interruptor "Avisar quando a ofensiva
 * estiver em risco" está escondido até a API ter o campo.
 */

export const META_MINIMA = 1;
export const META_MAXIMA = 12;
/** Padrão do domínio (`META_DIARIA_PADRAO`). */
export const META_PADRAO = 4;
export const NOME_MAXIMO = 40;
export const FORMAS: readonly FormaMascote[] = ["polvo", "flor", "fantasma", "gota", "triangulo", "quadrado"];
const TODOS_OS_DIAS = [0, 1, 2, 3, 4, 5, 6];

export interface EstadoDoHabito {
  nome: string;
  forma: FormaMascote;
  cor: CorHabito;
  /** 0 = domingo … 6 = sábado. */
  diasAtivos: number[];
  meta: number;
}

export function habitoInicial(): EstadoDoHabito {
  return { nome: "", forma: "polvo", cor: "roxo", diasAtivos: [...TODOS_OS_DIAS], meta: META_PADRAO };
}

export function estadoDoHabito(h: Habito): EstadoDoHabito {
  return {
    nome: h.nome,
    forma: h.mascote.forma,
    cor: h.mascote.cor,
    diasAtivos: [...h.diasAtivos],
    meta: h.meta,
  };
}

export function passoDaMeta(meta: number, delta: number): number {
  return Math.min(META_MAXIMA, Math.max(META_MINIMA, meta + delta));
}

export function alternarDia(dias: readonly number[], dia: number): number[] {
  return dias.includes(dia) ? dias.filter((d) => d !== dia) : [...dias, dia].sort((a, b) => a - b);
}

export type ErrosDoHabito = Partial<Record<"nome" | "diasAtivos" | "meta", string>>;

/** `metaAtual`: a meta que o hábito já tem passa mesmo fora de 1–12 (a IA pode ter criado com outra). */
export function validarHabito(e: EstadoDoHabito, metaAtual?: number): ErrosDoHabito {
  const erros: ErrosDoHabito = {};
  const nome = e.nome.trim();
  if (!nome) erros.nome = "Dê um nome ao hábito";
  else if (nome.length > NOME_MAXIMO) erros.nome = `Use até ${NOME_MAXIMO} caracteres`;
  if (e.diasAtivos.length === 0) erros.diasAtivos = "Escolha pelo menos um dia";
  const foraDaFaixa = !Number.isInteger(e.meta) || e.meta < META_MINIMA || e.meta > META_MAXIMA;
  if (foraDaFaixa && e.meta !== metaAtual) {
    erros.meta = `Meta de ${META_MINIMA} a ${META_MAXIMA}`;
  }
  return erros;
}

export function pedidoDoHabito(e: EstadoDoHabito): PedidoDeHabito {
  return {
    name: e.nome.trim(),
    icon: e.forma,
    color: e.cor,
    activeWeekdays: [...e.diasAtivos].sort((a, b) => a - b),
    dailyGoal: e.meta,
  };
}

const NOMES_PLURAIS = {
  facil: ["fácil", "fáceis"],
  media: ["média", "médias"],
  dificil: ["difícil", "difíceis"],
} as const;

function termo(qtd: number, nivel: keyof typeof NOMES_PLURAIS): string {
  return `${qtd} ${NOMES_PLURAIS[nivel][qtd === 1 ? 0 : 1]}`;
}

/** Uma combinação em texto, da maior dificuldade para a menor: "1 difícil + 1 fácil". */
function combinacao(dificeis: number, medias: number, faceis: number): { texto: string; itens: number } {
  const partes: string[] = [];
  if (dificeis) partes.push(termo(dificeis, "dificil"));
  if (medias) partes.push(termo(medias, "media"));
  if (faceis) partes.push(termo(faceis, "facil"));
  return { texto: partes.join(" + "), itens: dificeis + medias + faceis };
}

/**
 * O que fecha a meta (§3.11), ex.: 4 → "4 = 2 médias ou 1 difícil + 1 fácil". Duas formas:
 * só médias (+ uma fácil se a meta for ímpar) e o máximo de difíceis (+ o resto). A que
 * pede menos itens vem antes; empate, médias primeiro. Pontos de `PONTOS_DO_NIVEL`.
 */
export function dicaDaMeta(meta: number): string {
  const pd = PONTOS_DO_NIVEL.dificil;
  const pm = PONTOS_DO_NIVEL.media;
  const pf = PONTOS_DO_NIVEL.facil;
  const soMedias = combinacao(0, Math.floor(meta / pm), (meta % pm) / pf);
  const dificeis = Math.floor(meta / pd);
  const resto = meta % pd;
  const comDificeis = combinacao(dificeis, Math.floor(resto / pm), (resto % pm) / pf);
  const opcoes = [soMedias, comDificeis]
    .sort((a, b) => a.itens - b.itens)
    .map((c) => c.texto)
    .filter((t, i, todas) => t && todas.indexOf(t) === i);
  return `${meta} = ${opcoes.join(" ou ")}`;
}
