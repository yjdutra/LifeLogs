#!/usr/bin/env node
/**
 * Artes do widget de ofensiva: das SVGs-fonte (src/widget/artes/*.svg) para o app.
 *
 *   node scripts/gerar-artes.mjs                    # gera o módulo e a prévia do seletor
 *   node scripts/gerar-artes.mjs --folha saida.png  # também a folha de revisão das 23 artes
 *   node scripts/gerar-artes.mjs --conferir         # só confere se o módulo gerado está em dia
 *
 * 1. Lê cada SVG: o degradê `#fundo-degrade`, os `<defs>` do palco e o grupo `#palco`. Os
 *    objetos de cena ficam em `<g class="cena">` (somem quando o palco encolhe abaixo de 0,6)
 *    e os mascotes em `<g class="mascote">`.
 * 2. Confere as regras da arte (§2.2 e §2.7): a zona de texto (x 14–128, y 14–96) só tem fundo,
 *    todo palco tem mascote e cada SVG do catálogo existe.
 * 3. Grava src/widget/artes/artes.gerado.ts (o que o widget usa no aparelho).
 * 4. Renderiza assets/widget/previa-ofensiva.png (ativa-tarde-01 com "12", §2.1) com a mesma
 *    composição do widget (src/widget/svg.ts) e, com --folha, a folha de contato com texto.
 *
 * Usa @resvg/resvg-js (devDependency) e a fonte Roboto do sistema para os textos de revisão.
 */
import { Resvg } from "@resvg/resvg-js";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR_ARTES = join(APP, "src/widget/artes");
const GERADO = join(DIR_ARTES, "artes.gerado.ts");
const PREVIA = join(APP, "assets/widget/previa-ofensiva.png");

// Os módulos do app importam sem extensão (padrão do Metro); no Node, tenta ".ts".
registerHooks({
  resolve(especificador, contexto, proximo) {
    try {
      return proximo(especificador, contexto);
    } catch (erro) {
      if (especificador.startsWith(".")) return proximo(`${especificador}.ts`, contexto);
      throw erro;
    }
  },
});

// --- leitura das SVGs ---------------------------------------------------------------------

/** O conteúdo do elemento que começa em `inicio` (índice do "<g"), contando os <g> aninhados. */
function conteudoDoGrupo(svg, inicio) {
  const abre = svg.indexOf(">", inicio) + 1;
  const re = /<g\b|<\/g>/g;
  re.lastIndex = abre;
  let nivel = 1;
  for (let m = re.exec(svg); m; m = re.exec(svg)) {
    nivel += m[0] === "</g>" ? -1 : 1;
    if (nivel === 0) return { dentro: svg.slice(abre, m.index), fim: m.index + 4 };
  }
  throw new Error("grupo sem fechamento");
}

function semGruposDeCena(palco) {
  let saida = palco;
  for (let i = saida.indexOf('<g class="cena"'); i >= 0; i = saida.indexOf('<g class="cena"')) {
    const { fim } = conteudoDoGrupo(saida, i);
    saida = saida.slice(0, i) + saida.slice(fim);
  }
  return saida;
}

const compactar = (s) => s.replace(/\s*\n\s*/g, " ").replace(/>\s+</g, "><").trim();

function lerArte(id) {
  const svg = readFileSync(join(DIR_ARTES, `${id}.svg`), "utf8");
  const grad = /<linearGradient id="fundo-degrade"[^>]*>([\s\S]*?)<\/linearGradient>/.exec(svg);
  if (!grad) throw new Error(`${id}: falta o degradê #fundo-degrade`);
  const fundo = [...grad[1].matchAll(/stop-color="(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1].toUpperCase());
  if (fundo.length !== 2) throw new Error(`${id}: o fundo precisa de 2 paradas`);
  const defs = /<defs>([\s\S]*?)<\/defs>/.exec(svg)?.[1] ?? "";
  const defsDoPalco = defs
    .replace(/<clipPath id="borda">[\s\S]*?<\/clipPath>/, "")
    .replace(/<linearGradient id="fundo-degrade"[\s\S]*?<\/linearGradient>/, "");
  const iFundo = svg.indexOf('<g id="fundo">');
  if (iFundo < 0) throw new Error(`${id}: falta o grupo #fundo`);
  if (compactar(conteudoDoGrupo(svg, iFundo).dentro) !== '<rect width="250" height="110" fill="url(#fundo-degrade)"/>') {
    throw new Error(`${id}: o #fundo só pode ter o retângulo do degradê`);
  }
  const iPalco = svg.indexOf('<g id="palco">');
  if (iPalco < 0) throw new Error(`${id}: falta o grupo #palco`);
  const palco = compactar(conteudoDoGrupo(svg, iPalco).dentro);
  if (!palco.includes('class="mascote"')) throw new Error(`${id}: o palco precisa de um mascote`);
  const mascotes = palco.match(/class="mascote"/g).length;
  if (mascotes > 2) throw new Error(`${id}: no máximo 2 mascotes`);
  return { id, svg, fundo, defs: compactar(defsDoPalco), palco, soMascote: compactar(semGruposDeCena(palco)) };
}

// --- conferência da zona de texto -------------------------------------------------------------

const FONTE = {
  loadSystemFonts: true,
  defaultFontFamily: "Roboto",
};

function renderizar(svg, largura) {
  return new Resvg(svg, { font: FONTE, fitTo: { mode: "width", value: largura } }).render();
}

/** Nenhum pixel do palco (sem o fundo) pode cair na zona de texto x 14–128, y 14–96. */
function conferirZonaDeTexto(arte) {
  const escala = 4;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="250" height="110" viewBox="0 0 250 110"><defs>${arte.defs}</defs>${arte.palco}</svg>`;
  const img = renderizar(svg, 250 * escala);
  const px = img.pixels;
  for (let y = 14 * escala; y < 96 * escala; y++) {
    for (let x = 14 * escala; x < 128 * escala; x++) {
      const a = px[(y * img.width + x) * 4 + 3];
      if (a > 10) throw new Error(`${arte.id}: objeto na zona de texto em (${(x / escala).toFixed(1)}, ${(y / escala).toFixed(1)})`);
    }
  }
}

// --- módulo gerado ----------------------------------------------------------------------------

function moduloGerado(artes) {
  const linhas = artes.map(
    (a) =>
      `  ${JSON.stringify(a.id)}: {\n    fundo: [${JSON.stringify(a.fundo[0])}, ${JSON.stringify(a.fundo[1])}],\n` +
      `    defs: ${JSON.stringify(a.defs)},\n    palco: ${JSON.stringify(a.palco)},\n    soMascote: ${JSON.stringify(a.soMascote)},\n  },`,
  );
  return `// Gerado por scripts/gerar-artes.mjs a partir de src/widget/artes/*.svg. Não edite à mão:
// mude a SVG e rode \`node scripts/gerar-artes.mjs\`.
import type { ArteId } from "../catalogo";

export interface SvgDaArte {
  /** Paradas do degradê vertical do fundo (de cima para baixo). */
  fundo: readonly [string, string];
  /** \`<defs>\` usados pelo palco (degradês de cena). */
  defs: string;
  /** Mascotes e objetos, nas coordenadas da referência 250×110 (x 128–250). */
  palco: string;
  /** Só os mascotes, para quando o palco fica pequeno demais (escala < 0,6). */
  soMascote: string;
}

export const ARTES_SVG: Record<ArteId, SvgDaArte> = {
${linhas.join("\n")}
};
`;
}

// --- folha de revisão -------------------------------------------------------------------------

/** Largura de um texto (px) com a Roboto, medida pelo próprio resvg. */
function larguraDoTexto(texto, tamanho, peso) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="60"><text x="0" y="40" font-family="Roboto" font-weight="${peso}" font-size="${tamanho}">${escapar(texto)}</text></svg>`;
  const caixa = new Resvg(svg, { font: FONTE }).getBBox();
  return caixa ? caixa.width : texto.length * tamanho * 0.55;
}

const escapar = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** Quebra gulosa em até 2 linhas de `largura`, como o TextView do widget (maxLines 2). */
function quebrar(texto, tamanho, peso, largura) {
  const palavras = texto.split(" ");
  const linhas = [];
  let atual = "";
  for (const p of palavras) {
    const tentativa = atual ? `${atual} ${p}` : p;
    if (!atual || larguraDoTexto(tentativa, tamanho, peso) <= largura) atual = tentativa;
    else {
      linhas.push(atual);
      atual = p;
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

/** O grupo `#guia-texto` (§2.3) por cima da arte, para revisar contraste e espaço. */
function guiaDeTexto(cat, svgMod, { id, estado, numero }) {
  const { tinta } = cat.ARTES[id];
  if (id === "neutra") {
    const linhas = quebrar(numero, 17, 700, 114);
    const topo = 55 - (linhas.length * 21) / 2 + 15;
    return `<text font-family="Roboto" font-weight="700" font-size="17" fill="#FFFFFF">${linhas
      .map((l, i) => `<tspan x="15" y="${topo + i * 21}">${escapar(l)}</tspan>`)
      .join("")}</text>`;
  }
  const ap = cat.aparenciaDoTexto(estado, tinta);
  const frase = cat.fraseDe(estado, id);
  const linhas = quebrar(frase, 13, 500, 114);
  const desce = linhas.length === 1 ? 8.5 : 0;
  const chama = svgMod.svgDaChama(ap.chama, tinta).replace("<svg ", `<svg x="14" y="${16 + desce}" `);
  return (
    chama +
    `<text x="44" y="${43 + desce}" font-family="Roboto" font-weight="700" font-size="34" fill="${ap.numero}">${numero}</text>` +
    `<text font-family="Roboto" font-weight="500" font-size="13" fill="${ap.frase}">${linhas
      .map((l, i) => `<tspan x="15" y="${66 + desce + i * 17}">${escapar(l)}</tspan>`)
      .join("")}</text>`
  );
}

function widgetComTexto(cat, svgMod, caso, largura = 250, altura = 110, comSelo = false) {
  const arte = svgMod.svgDaArte(caso.id, largura, altura, comSelo);
  return arte.replace(/<\/svg>$/, `${guiaDeTexto(cat, svgMod, caso)}</svg>`);
}

const idsUnicos = (svg, sufixo) =>
  svg.replace(/id="([^"]+)"/g, `id="$1-${sufixo}"`).replace(/url\(#([^)]+)\)/g, `url(#$1-${sufixo})`);

function folhaDeContato(cat, svgMod) {
  const casos = cat.IDS_DAS_ARTES.map((id) => {
    const estado = id.startsWith("ativa") ? "ativa" : id.startsWith("risco") ? "risco" : id.startsWith("comecar") ? "comecar" : null;
    return { id, estado, numero: estado === "comecar" ? "0" : id === "neutra" ? "Entre no LifeLogs" : "12" };
  });
  // Extras: a folga (arte de ativa com "Hoje é folga") e o selo de dados antigos.
  const extras = [
    { id: "ativa-tarde-02", estado: "folga", numero: "12", rotulo: "folga (ativa-tarde-02)" },
    { id: "ativa-noite-01", estado: "folga", numero: "12", rotulo: "folga (ativa-noite-01)" },
    { id: "risco-tarde-01", estado: "risco", numero: "1234", rotulo: "4 dígitos + selo de dados antigos", selo: true },
  ];
  const todos = [...casos, ...extras];
  const colunas = 3;
  const celulaL = 270;
  const celulaA = 142;
  const linhas = Math.ceil(todos.length / colunas);
  const quadros = todos
    .map((c, i) => {
      const x = 20 + (i % colunas) * celulaL;
      const y = 20 + Math.floor(i / colunas) * celulaA;
      // Ids únicos por célula: numa folha só, ids repetidos fariam todas usarem o 1º degradê.
      const svg = idsUnicos(widgetComTexto(cat, svgMod, c, 250, 110, c.selo), `c${i}`).replace("<svg ", `<svg x="${x}" y="${y}" `);
      return `${svg}<text x="${x + 4}" y="${y + 126}" font-family="Roboto" font-size="11" fill="#A1A1AA">${escapar(c.rotulo ?? c.id)}</text>`;
    })
    .join("\n");
  const largura = 20 + colunas * celulaL;
  const altura = 20 + linhas * celulaA;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}"><rect width="${largura}" height="${altura}" fill="#F4F4F5"/><rect x="0" y="0" width="${largura}" height="${altura}" fill="#0F0F10" opacity="0.06"/>${quadros}</svg>`;
}

// --- principal --------------------------------------------------------------------------------

async function principal() {
  const cat = await import(pathToFileURL(join(APP, "src/widget/catalogo.ts")).href);
  const ids = cat.IDS_DAS_ARTES;
  const arquivos = readdirSync(DIR_ARTES).filter((f) => f.endsWith(".svg")).map((f) => f.slice(0, -4));
  const sobrando = arquivos.filter((f) => !ids.includes(f));
  if (sobrando.length) throw new Error(`SVG fora do catálogo: ${sobrando.join(", ")}`);
  const artes = ids.map((id) => {
    if (!existsSync(join(DIR_ARTES, `${id}.svg`))) throw new Error(`falta a SVG de ${id}`);
    return lerArte(id);
  });
  for (const a of artes) conferirZonaDeTexto(a);

  const modulo = moduloGerado(artes);
  if (process.argv.includes("--conferir")) {
    const atual = existsSync(GERADO) ? readFileSync(GERADO, "utf8") : "";
    if (atual !== modulo) throw new Error("artes.gerado.ts desatualizado: rode node scripts/gerar-artes.mjs");
    console.log(`› ${artes.length} artes conferidas; módulo em dia`);
    return;
  }
  writeFileSync(GERADO, modulo);
  console.log(`› ${artes.length} artes conferidas e gravadas em src/widget/artes/artes.gerado.ts`);

  const svgMod = await import(pathToFileURL(join(APP, "src/widget/svg.ts")).href);
  mkdirSync(dirname(PREVIA), { recursive: true });
  const previa = widgetComTexto(cat, svgMod, { id: "ativa-tarde-01", estado: "ativa", numero: "12" });
  writeFileSync(PREVIA, renderizar(previa, 750).asPng());
  console.log("› prévia do seletor: assets/widget/previa-ofensiva.png");

  const i = process.argv.indexOf("--folha");
  if (i > 0 && process.argv[i + 1]) {
    const folha = folhaDeContato(cat, svgMod);
    const largura = Number(/width="(\d+)"/.exec(folha)[1]);
    writeFileSync(process.argv[i + 1], renderizar(folha, largura * 2).asPng());
    console.log(`› folha de revisão: ${process.argv[i + 1]}`);
  }
}

await principal();
