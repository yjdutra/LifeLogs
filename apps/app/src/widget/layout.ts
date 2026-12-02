import { aparenciaDoTexto, ARTES, type ArteId, COR_CLARA, fraseDe } from "./catalogo";
import { descricaoParaLeitor, type Exibicao } from "./estado";
import { svgDaArte, svgDaChama } from "./svg";

/**
 * O widget como dados (§2.2 e §2.3), sem nada da biblioteca nativa: `WidgetOfensiva.tsx` só
 * transforma isto em FlexWidget/SvgWidget/TextWidget. Assim o layout é testável no Jest.
 */

export interface TamanhoDoWidget {
  /** Largura e altura reais em dp (o launcher decide; a referência é 250 × 110). */
  largura: number;
  altura: number;
  /** Escala de fonte do sistema (1 = padrão). */
  escalaDaFonte: number;
}

export interface TextoDaOfensiva {
  tipo: "ofensiva";
  chamaSvg: string;
  numero: string;
  corNumero: string;
  /** 34 dp; 28 dp quando a altura é menor que 96 dp. Não escala com a fonte do sistema. */
  tamanhoNumero: number;
  frase: string;
  corFrase: string;
  /** 2; 1 quando a altura é menor que 96 dp ou a fonte do sistema passa de 115%. */
  linhasFrase: 1 | 2;
}

export interface TextoNeutro {
  tipo: "neutra";
  frase: string;
  cor: string;
}

export interface LayoutDoWidget {
  arte: ArteId;
  largura: number;
  altura: number;
  arteSvg: string;
  descricao: string;
  texto: TextoDaOfensiva | TextoNeutro;
}

export const LINK_DE_HOJE = "lifelogs://hoje";

/** Zona de texto da referência (dp): x 14–128, frase com até 114 de largura. */
export const ZONA_DE_TEXTO = { esquerda: 14, largura: 114, margemVertical: 14 } as const;

export function montarLayout(e: Exibicao, arte: ArteId, t: TamanhoDoWidget): LayoutDoWidget {
  const largura = Math.max(1, Math.round(t.largura));
  const altura = Math.max(1, Math.round(t.altura));
  if (e.tipo === "neutra") {
    return {
      arte: "neutra",
      largura,
      altura,
      arteSvg: svgDaArte("neutra", largura, altura),
      descricao: descricaoParaLeitor(e, e.frase),
      texto: { tipo: "neutra", frase: e.frase, cor: COR_CLARA },
    };
  }
  const { tinta } = ARTES[arte];
  const ap = aparenciaDoTexto(e.estado, tinta);
  const frase = fraseDe(e.estado, arte);
  const baixo = altura < 96;
  return {
    arte,
    largura,
    altura,
    arteSvg: svgDaArte(arte, largura, altura, e.dadosDe !== null),
    descricao: descricaoParaLeitor(e, frase),
    texto: {
      tipo: "ofensiva",
      chamaSvg: svgDaChama(ap.chama, tinta),
      numero: String(e.dias),
      corNumero: ap.numero,
      tamanhoNumero: baixo ? 28 : 34,
      frase,
      corFrase: ap.frase,
      linhasFrase: baixo || t.escalaDaFonte > 1.15 ? 1 : 2,
    },
  };
}
