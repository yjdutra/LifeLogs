import { ARTES_SVG } from "./artes/artes.gerado";
import type { ArteId, Tinta, VarianteChama } from "./catalogo";

/**
 * Composição das SVGs do widget no tamanho real (conhecimento/widget-e-icone.md §2.2, §2.3 e
 * §2.5). A arte vira imagem no aparelho (o SvgWidget renderiza a SVG em bitmap); a chama, o
 * número e a frase são nativos, por cima.
 *
 * Só imports relativos: `scripts/gerar-artes.mjs` usa este arquivo no Node para a prévia do
 * seletor e a folha de revisão, então o que se vê lá é o que o widget desenha.
 */

/** Medidas de referência (dp). O palco ocupa x 128–250 da referência. */
export const REFERENCIA = { largura: 250, altura: 110, palcoX: 128, palcoLargura: 122, raio: 20 } as const;

/** Escala do palco (§2.3): `min(H/110, (W − 120)/122)`, mínimo 0,6. Abaixo disso, só o mascote. */
export function escalaDoPalco(largura: number, altura: number): { escala: number; soMascote: boolean } {
  const bruta = Math.min(altura / REFERENCIA.altura, (largura - 120) / REFERENCIA.palcoLargura);
  return { escala: Math.max(0.6, bruta), soMascote: bruta < 0.6 };
}

const n = (v: number) => String(Math.round(v * 100) / 100);

/** `cloud-off` do Lucide (24×24), traço branco. */
const NUVEM_RISCADA =
  '<path d="M10.94 5.274A7 7 0 0 1 15.71 10h1.79a4.5 4.5 0 0 1 4.222 6.057"/>' +
  '<path d="M18.796 18.81A4.5 4.5 0 0 1 17.5 19H9A7 7 0 0 1 5.79 5.78"/><path d="m2 2 20 20"/>';

/** Selo de dados antigos (§2.11): ícone de 14 dp num círculo preto a 35%, no alto à direita. */
function selo(largura: number): string {
  const cx = largura - 18;
  const cy = 18;
  const s = 14 / 24;
  return (
    `<circle cx="${n(cx)}" cy="${cy}" r="11" fill="#000000" fill-opacity="0.35"/>` +
    `<g transform="translate(${n(cx - 7)} ${cy - 7}) scale(${n(s)})" fill="none" stroke="#FFFFFF" ` +
    `stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${NUVEM_RISCADA}</g>`
  );
}

const cache = new Map<string, string>();

/**
 * A arte no tamanho `largura × altura` (dp): fundo esticado e palco ancorado embaixo à
 * direita. A string fica em cache por (arte, tamanho, selo), como pede §2.3: as atualizações
 * de 30 min não recompõem nada.
 */
export function svgDaArte(id: ArteId, largura: number, altura: number, comSelo = false): string {
  const chave = `${id}|${largura}|${altura}|${comSelo ? 1 : 0}`;
  const pronta = cache.get(chave);
  if (pronta) return pronta;
  const arte = ARTES_SVG[id];
  const { escala, soMascote } = escalaDoPalco(largura, altura);
  const x = largura - REFERENCIA.palcoLargura * escala;
  const y = altura - REFERENCIA.altura * escala;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(largura)}" height="${n(altura)}" viewBox="0 0 ${n(largura)} ${n(altura)}">` +
    `<defs><clipPath id="borda"><rect width="${n(largura)}" height="${n(altura)}" rx="${REFERENCIA.raio}"/></clipPath>` +
    `<linearGradient id="fundo-degrade" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="${arte.fundo[0]}"/><stop offset="1" stop-color="${arte.fundo[1]}"/></linearGradient>` +
    `${arte.defs}</defs>` +
    `<g clip-path="url(#borda)">` +
    `<rect width="${n(largura)}" height="${n(altura)}" fill="url(#fundo-degrade)"/>` +
    `<g transform="translate(${n(x)} ${n(y)}) scale(${n(escala)}) translate(-${REFERENCIA.palcoX} 0)">` +
    `${soMascote ? arte.soMascote : arte.palco}</g>` +
    `${comSelo ? selo(largura) : ""}</g></svg>`;
  cache.set(chave, svg);
  return svg;
}

const CHAMA_EXTERNA =
  "M12 1.5 C15.5 5 19.5 8.5 19.5 14 C19.5 18.4 16.1 22 12 22 C7.9 22 4.5 18.4 4.5 14 C4.5 10.6 6.4 8.2 8.2 6.6 C8.4 8.6 9.3 10 10.6 10.6 C10.4 7.2 10.9 4.2 12 1.5 Z";
const CHAMA_INTERNA =
  "M12 13 C13.6 14.6 15 15.8 15 17.6 C15 19.4 13.7 20.6 12 20.6 C10.3 20.6 9 19.4 9 17.6 C9 15.8 10.4 14.6 12 13 Z";

/** As 3 chamas de §2.5 (26×26 dp). A apagada segue a tinta da arte. */
export function svgDaChama(variante: VarianteChama, tinta: Tinta): string {
  const abre = '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24">';
  if (variante === "acesa") {
    return (
      abre +
      '<defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFC83D"/>' +
      '<stop offset="1" stop-color="#FF5A1F"/></linearGradient></defs>' +
      `<path fill="url(#f)" d="${CHAMA_EXTERNA}"/><path fill="#FFF3C4" d="${CHAMA_INTERNA}"/></svg>`
    );
  }
  if (variante === "risco") {
    return (
      abre +
      `<path fill="#FFFFFF" d="${CHAMA_EXTERNA}"/>` +
      `<path fill="#000000" fill-opacity="0.18" d="${CHAMA_INTERNA}"/>` +
      '<circle cx="18" cy="18" r="5" fill="#E11D48" stroke="#FFFFFF" stroke-width="1.5"/>' +
      '<rect x="17.3" y="14.8" width="1.4" height="4.2" rx="0.7" fill="#FFFFFF"/>' +
      '<circle cx="18" cy="20.9" r="0.85" fill="#FFFFFF"/></svg>'
    );
  }
  const [cor, opacidade] = tinta === "escura" ? ["#1B1B22", "0.4"] : ["#FFFFFF", "0.5"];
  return `${abre}<path fill="${cor}" fill-opacity="${opacidade}" d="${CHAMA_EXTERNA}"/></svg>`;
}
