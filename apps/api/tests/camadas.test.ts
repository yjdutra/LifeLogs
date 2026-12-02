import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import ts from "typescript";
import { afterAll, describe, expect, it } from "vitest";

/**
 * Guarda da arquitetura: rotas (API) e mcp são fachadas finas sobre o domínio.
 * Só `src/dominio/` fala com o banco; fora dele, apenas `lib/prisma.ts` (que cria
 * o cliente) e `index.ts` (raiz de composição, faz o `$disconnect`).
 *
 * Usa o compilador do TypeScript em vez de regex, para pegar toda forma de import
 * (`import type`, re-export, `import()` dinâmico, import só de efeito, subcaminho
 * de `@prisma/client`) e o caminho indireto: um símbolo do banco reexportado por
 * outro módulo (ex.: o domínio fazendo `export { prisma }`).
 */
const SRC = resolve(import.meta.dirname, "../src");

const OPCOES: ts.CompilerOptions = {
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  target: ts.ScriptTarget.ES2022,
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  types: [],
};

function arquivosTs(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.(ts|mts|cts|tsx)$/.test(e.name) && !e.name.endsWith(".d.ts"))
    .map((e) => join(e.parentPath, e.name));
}

const caminhoRelativo = (src: string, arquivo: string) =>
  relative(src, arquivo).split(sep).join("/");

function podeTocarNoBanco(src: string, arquivo: string): boolean {
  const rel = caminhoRelativo(src, arquivo);
  return rel.startsWith("dominio/") || rel === "lib/prisma.ts" || rel === "index.ts";
}

function ehModuloDeBanco(src: string, arquivo: string, especificador: string): boolean {
  if (/^(@prisma\/client|\.prisma\/client)(\/|$)/.test(especificador)) return true;
  if (!especificador.startsWith(".")) return false;
  const alvo = resolve(dirname(arquivo), especificador).replace(/\.(js|ts|mjs|mts)$/, "");
  const libPrisma = join(src, "lib", "prisma");
  return alvo === libPrisma || alvo === join(libPrisma, "index");
}

function resolverAlias(checker: ts.TypeChecker, simbolo: ts.Symbol | undefined) {
  if (simbolo && simbolo.flags & ts.SymbolFlags.Alias) return checker.getAliasedSymbol(simbolo);
  return simbolo;
}

/** Tudo que `lib/prisma.ts` exporta, mais tudo que ele importa de `@prisma/client`. */
function simbolosDoBanco(programa: ts.Program, checker: ts.TypeChecker, src: string) {
  const proibidos = new Set<ts.Symbol>();
  const libPrisma = programa.getSourceFile(join(src, "lib", "prisma.ts"));
  if (!libPrisma) return proibidos;

  const modulos: ts.Node[] = [libPrisma];
  for (const st of libPrisma.statements) {
    if (ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier)) {
      modulos.push(st.moduleSpecifier);
    }
  }
  for (const no of modulos) {
    const modulo = checker.getSymbolAtLocation(no);
    if (!modulo) continue;
    for (const exportado of checker.getExportsOfModule(modulo)) {
      const alvo = resolverAlias(checker, exportado);
      if (alvo) proibidos.add(alvo);
    }
  }
  return proibidos;
}

/** Lista `arquivo:linha: motivo` de cada acesso ao banco fora do lugar permitido. */
function violacoesDeCamada(src: string): string[] {
  const arquivos = arquivosTs(src);
  const fora = arquivos.filter((a) => !podeTocarNoBanco(src, a));
  const violacoes = new Set<string>();

  // 1. Import direto do banco, em qualquer forma sintática.
  for (const arquivo of fora) {
    const texto = readFileSync(arquivo, "utf8");
    for (const { fileName, pos } of ts.preProcessFile(texto, true, true).importedFiles) {
      if (ehModuloDeBanco(src, arquivo, fileName)) {
        const linha = texto.slice(0, pos).split("\n").length;
        violacoes.add(`${caminhoRelativo(src, arquivo)}:${linha}: importa ${fileName}`);
      }
    }
  }

  // 2. Indireto: um símbolo do banco que chega por re-export de outro módulo.
  const programa = ts.createProgram(arquivos, OPCOES);
  const checker = programa.getTypeChecker();
  const proibidos = simbolosDoBanco(programa, checker, src);
  for (const arquivo of fora) {
    const fonte = programa.getSourceFile(arquivo);
    if (!fonte) continue;
    const visitar = (no: ts.Node): void => {
      if (ts.isIdentifier(no)) {
        const alvo = resolverAlias(checker, checker.getSymbolAtLocation(no));
        if (alvo && proibidos.has(alvo)) {
          const linha = fonte.getLineAndCharacterOfPosition(no.getStart()).line + 1;
          violacoes.add(`${caminhoRelativo(src, arquivo)}:${linha}: usa ${no.text}`);
        }
      }
      ts.forEachChild(no, visitar);
    };
    visitar(fonte);
  }

  return [...violacoes].sort();
}

describe("camadas", () => {
  it("as fachadas existem (a guarda não passa por vazio)", () => {
    expect(arquivosTs(join(SRC, "rotas")).length).toBeGreaterThan(0);
    expect(arquivosTs(join(SRC, "mcp")).length).toBeGreaterThan(0);
  });

  it("só src/dominio/ alcança o prisma (além de lib/prisma.ts e index.ts)", () => {
    expect(violacoesDeCamada(SRC)).toEqual([]);
  });
});

describe("a guarda de camadas pega", () => {
  const raiz = mkdtempSync(join(tmpdir(), "lifelogs-camadas-"));
  const escrever = (caminho: string, texto: string) => {
    mkdirSync(dirname(join(raiz, caminho)), { recursive: true });
    writeFileSync(join(raiz, caminho), texto);
  };

  escrever("package.json", '{ "type": "module" }');
  escrever("src/lib/prisma.ts", "export const prisma = { consultar: () => 1 };\n");
  escrever(
    "src/dominio/x/index.ts",
    'export { prisma } from "../../lib/prisma.js";\nexport const regra = () => 2;\n',
  );
  escrever("src/lib/banco.ts", 'export { prisma as db } from "./prisma.js";\n');
  escrever(
    "src/rotas/ok.ts",
    'import { regra } from "../dominio/x/index.js";\nexport const a = regra();\n',
  );
  escrever(
    "src/rotas/direto.ts",
    'import { prisma } from "../lib/prisma.js";\nexport const b = prisma;\n',
  );
  escrever(
    "src/rotas/tipo.ts",
    'import type { prisma } from "../lib/prisma.js";\nexport type T = typeof prisma;\n',
  );
  escrever(
    "src/mcp/dinamico.ts",
    'export async function f() {\n  const m = await import("../lib/prisma.js");\n  return m;\n}\n',
  );
  escrever("src/mcp/efeito.ts", 'import "@prisma/client";\n');
  escrever("src/mcp/subcaminho.ts", 'export * from "@prisma/client/runtime/library";\n');
  escrever("src/mcp/gerado.ts", 'export type { Usuario } from ".prisma/client";\n');
  escrever(
    "src/mcp/via-dominio.ts",
    'import { prisma } from "../dominio/x/index.js";\nexport const c = prisma.consultar();\n',
  );
  escrever(
    "src/mcp/namespace.ts",
    'import * as dominio from "../dominio/x/index.js";\nexport const d = dominio.prisma;\n',
  );
  escrever("src/rotas/via-lib.ts", 'import { db } from "../lib/banco.js";\nexport const e = db;\n');

  afterAll(() => rmSync(raiz, { recursive: true, force: true }));

  const arquivosComViolacao = new Set(
    violacoesDeCamada(join(raiz, "src")).map((v) => v.split(":")[0] ?? v),
  );

  it.each([
    ["import direto", "rotas/direto.ts"],
    ["import type", "rotas/tipo.ts"],
    ["import() dinâmico", "mcp/dinamico.ts"],
    ["import só de efeito", "mcp/efeito.ts"],
    ["subcaminho de @prisma/client", "mcp/subcaminho.ts"],
    ["cliente gerado .prisma/client", "mcp/gerado.ts"],
    ["re-export pelo domínio", "mcp/via-dominio.ts"],
    ["namespace do domínio", "mcp/namespace.ts"],
    ["re-export por outro arquivo de lib/", "rotas/via-lib.ts"],
    ["arquivo de lib/ que reexporta o prisma", "lib/banco.ts"],
  ])("%s (%s)", (_caso, arquivo) => {
    expect([...arquivosComViolacao]).toContain(arquivo);
  });

  it("e não acusa a fachada que só chama regra do domínio, nem o próprio domínio", () => {
    expect(arquivosComViolacao.has("rotas/ok.ts")).toBe(false);
    expect([...arquivosComViolacao].some((a) => a.startsWith("dominio/"))).toBe(false);
  });
});
