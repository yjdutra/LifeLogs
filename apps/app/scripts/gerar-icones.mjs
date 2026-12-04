#!/usr/bin/env node
/**
 * Gera os PNGs do ícone do app (proposta C, "Anel do dia") a partir dos SVGs da especificação
 * (conhecimento/widget-e-icone.md §1.4). Usa @resvg/resvg-js (devDependency do app).
 *
 *   node scripts/gerar-icones.mjs                 # grava em assets/
 *   node scripts/gerar-icones.mjs --amostra a.png # também grava uma folha de conferência
 *
 * Saídas (assets/):
 *   icon.png                      SVG completo, 1024, sem canal alfa (iOS e legado)
 *   android-icon-background.png   só #background
 *   android-icon-foreground.png   só #foreground, fundo transparente
 *   android-icon-monochrome.png   versão monocromática (o Android 13+ usa só o alfa)
 *   splash-icon.png               só #foreground (a cor da splash vem do app.json)
 *   favicon.png                   48 px, do ícone completo
 *   notification-icon.png         96 px, branco com transparência (ícone pequeno do push no
 *                                 Android: o sistema usa só o alfa e pinta com a cor do
 *                                 plugin expo-notifications); o desenho monocromático
 *                                 recortado no anel, sem a margem do ícone adaptativo
 *
 * Confere o raio de segurança do ícone adaptativo: nenhum pixel visível do foreground nem da
 * versão monocromática pode passar de 313 px do centro (círculo de 66 dp em 108 dp).
 */
import { Resvg } from "@resvg/resvg-js";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync, crc32 } from "node:zlib";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const ASSETS = join(APP, "assets");
const RAIO_SEGURO = 313;

/** Grafite do fundo (o mesmo tom usado na splash e no adaptiveIcon.backgroundColor). */
export const GRAFITE = "#222226";

const POLVO =
  "M12 56 C12 30 29 12 50 12 C71 12 88 30 88 56 L88 70 C88 80 84 90 78 90 C73 90 72 84 70 78 C68 88 64 94 58 94 C53 94 52 86 50 80 C48 86 47 94 42 94 C36 94 32 88 30 78 C28 84 27 90 22 90 C16 90 12 80 12 70 Z";

const DEFS = `
  <defs>
    <radialGradient id="c-fundo" cx="512" cy="512" r="724" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#2A2A30"/>
      <stop offset="1" stop-color="#121214"/>
    </radialGradient>
    <linearGradient id="c-fogo" x1="790" y1="232" x2="232" y2="790" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#FFC83D"/>
      <stop offset="1" stop-color="#FF5A1F"/>
    </linearGradient>
  </defs>`;

const BACKGROUND = `
  <g id="background">
    <rect width="1024" height="1024" fill="url(#c-fundo)"/>
  </g>`;

const FOREGROUND = `
  <g id="foreground">
    <circle cx="512" cy="512" r="280" fill="none" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="60"/>
    <path d="M512 232 A280 280 0 1 1 232 512" fill="none" stroke="url(#c-fogo)" stroke-width="60" stroke-linecap="round"/>
    <g transform="translate(312 300) scale(4)">
      <path fill="#FFC83D" d="${POLVO}"/>
      <ellipse cx="36" cy="28" rx="12" ry="7" fill="#FFFFFF" opacity="0.3"/>
      <path d="M33 48 Q39 38 45 48 M55 48 Q61 38 67 48" fill="none" stroke="#1B1B22" stroke-width="4" stroke-linecap="round"/>
    </g>
  </g>`;

const MONO = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <mask id="c-mono" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
      <rect width="1024" height="1024" fill="#000"/>
      <path d="M512 232 A280 280 0 1 1 232 512" fill="none" stroke="#FFF" stroke-width="60" stroke-linecap="round"/>
      <g transform="translate(312 300) scale(4)">
        <path fill="#FFF" d="${POLVO}"/>
        <path d="M33 48 Q39 38 45 48 M55 48 Q61 38 67 48" fill="none" stroke="#000" stroke-width="4" stroke-linecap="round"/>
      </g>
    </mask>
  </defs>
  <rect width="1024" height="1024" fill="#FFFFFF" mask="url(#c-mono)"/>
</svg>`;

/** O monocromático recortado no anel (raio 280 + meio traço 30 + folga): ocupa o ícone todo. */
const NOTIFICACAO = MONO.replace('viewBox="0 0 1024 1024"', 'viewBox="196 196 632 632"');
if (NOTIFICACAO === MONO) throw new Error("viewBox do monocromático mudou: ajuste o recorte do ícone de notificação");

const svg = (...grupos) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${DEFS}${grupos.join("")}</svg>`;

export const SVG_COMPLETO = svg(BACKGROUND, FOREGROUND);
const SVG_BACKGROUND = svg(BACKGROUND);
const SVG_FOREGROUND = svg(FOREGROUND);

function renderizar(fonte, largura = 1024) {
  const img = new Resvg(fonte, { fitTo: { mode: "width", value: largura } }).render();
  return { largura: img.width, altura: img.height, rgba: img.pixels, png: img.asPng() };
}

/** PNG RGB (sem canal alfa), para o icon.png. Cada linha com filtro 0. */
function pngSemAlfa({ largura, altura, rgba }) {
  const linhas = Buffer.alloc(altura * (1 + largura * 3));
  for (let y = 0; y < altura; y++) {
    const base = y * (1 + largura * 3);
    linhas[base] = 0;
    for (let x = 0; x < largura; x++) {
      const i = (y * largura + x) * 4;
      if (rgba[i + 3] !== 255) throw new Error(`icon.png teria transparência em (${x}, ${y})`);
      linhas.set([rgba[i], rgba[i + 1], rgba[i + 2]], base + 1 + x * 3);
    }
  }
  const bloco = (tipo, dados) => {
    const t = Buffer.from(tipo, "ascii");
    const tam = Buffer.alloc(4);
    tam.writeUInt32BE(dados.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, dados])) >>> 0);
    return Buffer.concat([tam, t, dados, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largura, 0);
  ihdr.writeUInt32BE(altura, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco("IHDR", ihdr),
    bloco("IDAT", deflateSync(linhas, { level: 9 })),
    bloco("IEND", Buffer.alloc(0)),
  ]);
}

/** Ícone de notificação: todo pixel visível é branco e há transparência (o Android só lê o alfa). */
function conferirBrancoComAlfa({ rgba }) {
  let transparentes = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) transparentes++;
    // resvg devolve alfa pré-multiplicado: branco vira (a, a, a, a)
    else if (rgba[i] !== rgba[i + 3] || rgba[i + 1] !== rgba[i + 3] || rgba[i + 2] !== rgba[i + 3]) {
      throw new Error("notification-icon.png tem pixel que não é branco");
    }
  }
  if (transparentes === 0) throw new Error("notification-icon.png sem transparência");
}

/** Maior distância ao centro (512, 512) de um pixel com alfa > 8 (ignora o antisserrilhado fraco). */
function raioMaximo({ largura, altura, rgba }) {
  let max = 0;
  const c = largura / 2;
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      if (rgba[(y * largura + x) * 4 + 3] > 8) {
        const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        if (d > max) max = d;
      }
    }
  }
  return max;
}

function principal() {
  const completo = renderizar(SVG_COMPLETO);
  const fundo = renderizar(SVG_BACKGROUND);
  const frente = renderizar(SVG_FOREGROUND);
  const mono = renderizar(MONO);

  for (const [nome, img] of [
    ["foreground", frente],
    ["monochrome", mono],
  ]) {
    const r = raioMaximo(img);
    console.log(`› raio máximo do ${nome}: ${r.toFixed(1)} px (limite ${RAIO_SEGURO})`);
    if (r > RAIO_SEGURO) throw new Error(`${nome} passa do raio de segurança`);
  }

  writeFileSync(join(ASSETS, "icon.png"), pngSemAlfa(completo));
  writeFileSync(join(ASSETS, "android-icon-background.png"), fundo.png);
  writeFileSync(join(ASSETS, "android-icon-foreground.png"), frente.png);
  writeFileSync(join(ASSETS, "android-icon-monochrome.png"), mono.png);
  writeFileSync(join(ASSETS, "splash-icon.png"), frente.png);
  writeFileSync(join(ASSETS, "favicon.png"), renderizar(SVG_COMPLETO, 48).png);
  const notificacao = renderizar(NOTIFICACAO, 96);
  conferirBrancoComAlfa(notificacao);
  writeFileSync(join(ASSETS, "notification-icon.png"), notificacao.png);
  console.log("› ícones gravados em assets/");

  const i = process.argv.indexOf("--amostra");
  if (i > 0 && process.argv[i + 1]) {
    writeFileSync(process.argv[i + 1], renderizar(folhaDeConferencia(), 1600).png);
    console.log(`› folha de conferência: ${process.argv[i + 1]}`);
  }
}

/**
 * Folha para revisão: o ícone completo, as máscaras do launcher (72 dp de 108: círculo, squircle e gota),
 * a guia de r = 313, a versão monocromática e o ícone em 48 dp.
 */
function folhaDeConferencia() {
  const corpo = `${BACKGROUND}${FOREGROUND}`;
  const monoInterno = MONO.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  const quadro = (x, y, rotulo, conteudo, clip) => `
    <g transform="translate(${x} ${y}) scale(0.3)">
      ${clip ? `<g clip-path="url(#${clip})">${conteudo}</g>` : conteudo}
    </g>
    <text x="${x + 153.6}" y="${y + 340}" text-anchor="middle" font-family="Roboto" font-size="20" fill="#E4E4E7">${rotulo}</text>`;
  const guia = `<circle cx="512" cy="512" r="313" fill="none" stroke="#FF00FF" stroke-width="6"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="800" viewBox="0 0 1600 800">
  ${DEFS}
  <defs>
    <clipPath id="m-circulo"><circle cx="512" cy="512" r="341"/></clipPath>
    <clipPath id="m-squircle"><rect x="171" y="171" width="682" height="682" rx="228"/></clipPath>
    <clipPath id="m-gota"><path d="M512 171 H853 V512 A341 341 0 1 1 512 171 Z"/></clipPath>
    <clipPath id="m-mono"><circle cx="512" cy="512" r="341"/></clipPath>
  </defs>
  <rect width="1600" height="800" fill="#0F0F10"/>
  <g transform="translate(40 40) scale(0.62)">${corpo}</g>
  <text x="357" y="700" text-anchor="middle" font-family="Roboto" font-size="22" fill="#E4E4E7">icon.png (1024)</text>
  ${quadro(720, 30, "círculo + guia r=313", corpo + guia, "m-circulo")}
  ${quadro(1060, 30, "squircle", corpo, "m-squircle")}
  ${quadro(720, 400, "gota", corpo, "m-gota")}
  ${quadro(1060, 400, "monocromático", `<rect width="1024" height="1024" fill="#3B3B45"/>${monoInterno}`, "m-mono")}
  <g transform="translate(1440 120)">
    <g transform="scale(0.1406) translate(-171 -171)"><g clip-path="url(#m-squircle)">${corpo}</g></g>
    <text x="72" y="170" text-anchor="middle" font-family="Roboto" font-size="18" fill="#E4E4E7">48 dp</text>
  </g>
</svg>`;
}

principal();
