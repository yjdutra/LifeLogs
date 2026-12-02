import type { ExpressaoMascote } from "@/dados/tipos";

/**
 * Textos do EstadoMotivacional (interface.md §4, tabela). Recebe os números e os níveis
 * prontos do domínio e só escolhe mascote e frase. "Ofensiva garantida" e "Meta batida"
 * saem de `mantida` e `bateuMeta`, nunca dos pontos; os pontos só entram nos números
 * do subtítulo ("Falta 1 ponto", "+2 extras").
 */

export interface Motivacao {
  expressao: ExpressaoMascote;
  titulo: string;
  subtitulo: string;
}

const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios);

export interface EntradaHabito {
  pontos: number;
  meta: number;
  ofensiva: number;
  folga: boolean;
  nome: string;
  /** Ofensiva mantida hoje (nível 1), do domínio. */
  mantida: boolean;
  /** Meta do dia batida (nível 2), do domínio. */
  bateuMeta: boolean;
}

export function motivacaoDoHabito(e: EntradaHabito): Motivacao {
  const { pontos, meta, ofensiva, folga, nome, mantida, bateuMeta } = e;
  if (bateuMeta) {
    const extras = pontos - meta;
    if (extras <= 0) return { expressao: "feliz", titulo: "Meta batida!", subtitulo: `Dia completo em ${nome}` };
    return {
      expressao: "feliz",
      titulo: "Acima da meta",
      subtitulo: `+${extras} ${plural(extras, "extra", "extras")} no histórico`,
    };
  }
  if (!mantida && folga) {
    return { expressao: "sonolenta", titulo: "Dia de folga", subtitulo: "Hoje não conta para a ofensiva" };
  }
  if (!mantida) {
    return {
      expressao: "sonolenta",
      titulo: "Nada ainda hoje",
      subtitulo:
        ofensiva > 0
          ? `1 item mantém sua ofensiva de ${ofensiva} ${plural(ofensiva, "dia", "dias")}`
          : "1 item começa uma ofensiva",
    };
  }
  const falta = Math.max(1, meta - pontos);
  return {
    expressao: "neutra",
    titulo: "Ofensiva garantida",
    subtitulo: `${plural(falta, "Falta", "Faltam")} ${falta} ${plural(falta, "ponto", "pontos")} para a meta`,
  };
}

/** Níveis do escopo geral (`dados.geral`): sem eles, saem dos níveis de cada hábito ativo. */
export interface NiveisGerais {
  mantida: boolean;
  bateuMeta: boolean;
}

/** Escopo geral: a contagem de hábitos no lugar do nome. Hábitos de folga ficam de fora. */
export function motivacaoGeral(
  habitos: readonly EntradaHabito[],
  ofensiva: number,
  niveis?: NiveisGerais,
): Motivacao {
  const ativos = habitos.filter((h) => !h.folga);
  if (ativos.length === 0) {
    return {
      expressao: "sonolenta",
      titulo: "Dia de folga",
      subtitulo: "A ofensiva não quebra hoje",
    };
  }
  // Ponto em hábito de folga não mantém a ofensiva geral (decisão 2026-12-02).
  const mantida = niveis?.mantida ?? ativos.some((h) => h.mantida);
  const bateuMeta = niveis?.bateuMeta ?? ativos.every((h) => h.bateuMeta);
  if (!mantida) {
    return motivacaoDoHabito({ pontos: 0, meta: 1, ofensiva, folga: false, nome: "", mantida: false, bateuMeta: false });
  }
  const semMeta = ativos.filter((h) => !h.bateuMeta);
  if (bateuMeta || semMeta.length === 0) {
    return {
      expressao: "feliz",
      titulo: "Meta batida!",
      subtitulo: `Dia completo em ${ativos.length} ${plural(ativos.length, "hábito", "hábitos")}`,
    };
  }
  const unico = semMeta.length === 1 ? semMeta[0] : undefined;
  if (unico) {
    const falta = Math.max(1, unico.meta - unico.pontos);
    return {
      expressao: "neutra",
      titulo: "Ofensiva garantida",
      subtitulo: `${plural(falta, "Falta", "Faltam")} ${falta} ${plural(falta, "ponto", "pontos")} para a meta em ${unico.nome}`,
    };
  }
  return {
    expressao: "neutra",
    titulo: "Ofensiva garantida",
    subtitulo: `${ativos.length - semMeta.length} de ${ativos.length} hábitos com meta`,
  };
}
