import { ARTES_SVG } from "../artes/artes.gerado";
import {
  aparenciaDoTexto,
  ARTES,
  type ArteId,
  COR_CLARA,
  type EstadoDaOfensiva,
  IDS_DAS_ARTES,
  poolDe,
} from "../catalogo";
import { contraste, luminancia } from "../contraste";

// O tsconfig do app só carrega os tipos do Jest (sem @types/node): tipagem mínima aqui.
declare const __dirname: string;
const { readFileSync, readdirSync } = jest.requireActual<{
  readFileSync(p: string, codificacao: "utf8"): string;
  readdirSync(p: string): string[];
}>("fs");
const DIR = `${__dirname}/../artes`;

/** As paradas do degradê do fundo, lidas da SVG-fonte (não do módulo gerado). */
function paradasDaSvg(id: ArteId): string[] {
  const svg = readFileSync(`${DIR}/${id}.svg`, "utf8");
  const grad = /<linearGradient id="fundo-degrade"[^>]*>([\s\S]*?)<\/linearGradient>/.exec(svg)?.[1] ?? "";
  return [...grad.matchAll(/stop-color="(#[0-9A-Fa-f]{6})"/g)].map((m) => (m[1] as string).toUpperCase());
}

/** Os estados que usam cada arte (a folga usa as de ativa). */
function estadosDa(id: ArteId): EstadoDaOfensiva[] {
  if (id.startsWith("ativa")) return ["ativa", "folga"];
  if (id.startsWith("risco")) return ["risco"];
  if (id.startsWith("comecar")) return ["comecar"];
  return [];
}

describe("catálogo de artes (§2.7)", () => {
  it("23 artes: 9 de ativa, 10 de risco, 3 de começar e a neutra", () => {
    expect(IDS_DAS_ARTES).toHaveLength(23);
    expect(IDS_DAS_ARTES.filter((i) => i.startsWith("ativa"))).toHaveLength(9);
    expect(IDS_DAS_ARTES.filter((i) => i.startsWith("risco"))).toHaveLength(10);
    expect(IDS_DAS_ARTES.filter((i) => i.startsWith("comecar"))).toHaveLength(3);
  });

  it("cada arte do catálogo tem a SVG-fonte, e não há SVG sobrando", () => {
    const svgs = readdirSync(DIR)
      .filter((f) => f.endsWith(".svg"))
      .map((f) => f.slice(0, -4))
      .sort();
    expect(svgs).toEqual([...IDS_DAS_ARTES].sort());
  });

  it("o módulo gerado está em dia com as SVGs (fundo) e todo palco tem mascote", () => {
    for (const id of IDS_DAS_ARTES) {
      expect([id, ...ARTES_SVG[id].fundo]).toEqual([id, ...paradasDaSvg(id)]);
      expect(ARTES_SVG[id].palco).toContain('class="mascote"');
      expect(ARTES_SVG[id].soMascote).toContain('class="mascote"');
      expect(ARTES_SVG[id].soMascote).not.toContain('class="cena"');
    }
  });

  it("todas as artes (menos a neutra) estão em algum pool, e os pools só têm artes do estado", () => {
    const periodos = ["manha", "tarde", "noite", "madrugada"] as const;
    const usadas = new Set<string>();
    for (const estado of ["ativa", "risco", "comecar", "folga"] as const) {
      for (const p of periodos) {
        for (const a of poolDe(estado, p)) {
          usadas.add(a);
          expect(estadosDa(a)).toContain(estado);
        }
      }
    }
    expect([...usadas].sort()).toEqual(IDS_DAS_ARTES.filter((i) => i !== "neutra").sort());
  });

  it("frases: até 24 caracteres e nenhuma palavra com mais de 14", () => {
    for (const id of IDS_DAS_ARTES) {
      const { frase } = ARTES[id];
      expect([id, frase.length <= 24]).toEqual([id, true]);
      for (const palavra of frase.split(" ")) expect([id, palavra, palavra.length <= 14]).toEqual([id, palavra, true]);
    }
  });

  it("toda arte de em risco é escura (tinta clara)", () => {
    for (const id of IDS_DAS_ARTES.filter((i) => i.startsWith("risco"))) expect(ARTES[id].tinta).toBe("clara");
  });
});

describe("contraste das 23 artes nas duas paradas do degradê (§2.6)", () => {
  type Caso = { id: ArteId; estado: EstadoDaOfensiva | null };
  const casos = IDS_DAS_ARTES.flatMap((id): Caso[] =>
    id === "neutra" ? [{ id, estado: null }] : estadosDa(id).map((estado) => ({ id, estado })),
  );

  it.each(casos)("$id ($estado)", ({ id, estado }) => {
    const paradas = paradasDaSvg(id);
    expect(paradas).toHaveLength(2);
    const { tinta } = ARTES[id];
    for (const fundo of paradas) {
      if (estado === null) {
        // Neutra: frase branca em 17 sp negrito
        expect(contraste(COR_CLARA, fundo)).toBeGreaterThanOrEqual(4.5);
        continue;
      }
      const ap = aparenciaDoTexto(estado, tinta);
      // frase (13 sp) ≥ 4,5:1; número (texto grande) ≥ 3:1
      expect({ fundo, frase: contraste(ap.frase, fundo) >= 4.5 }).toEqual({ fundo, frase: true });
      expect({ fundo, numero: contraste(ap.numero, fundo) >= 3 }).toEqual({ fundo, numero: true });
      // Regra para artes novas: luminância do fundo pela tinta
      const l = luminancia(fundo);
      if (tinta === "clara") expect(l).toBeLessThanOrEqual(0.18);
      else expect(l).toBeGreaterThanOrEqual(0.23);
      if (ap.numero === "#C2410C") expect(l).toBeGreaterThanOrEqual(0.56);
    }
  });

  it("contraste confere com valores conhecidos (WCAG)", () => {
    expect(contraste("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
    expect(contraste("#1B1B22", "#FFE08A")).toBeCloseTo(13.3, 0);
    expect(contraste("#FFFFFF", "#7F1D1D")).toBeGreaterThan(6);
  });
});
