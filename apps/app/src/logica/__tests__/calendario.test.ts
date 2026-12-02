import type { DiaDoHistorico, EstadoDoDia } from "@/dados/tipos";

import { estadoDaCelula, montarCalendario } from "../calendario";

const dias = (pares: [string, EstadoDoDia][]): DiaDoHistorico[] =>
  pares.map(([data, estado]) => ({ data, estado }));

// Dezembro de 2026 começa numa terça: a 1ª linha tem a segunda vazia.
const historico = dias([
  ["2026-11-30", "metaBatida"],
  ["2026-12-01", "ofensivaMantida"],
  ["2026-12-02", "inativo"],
  ["2026-12-03", "ofensivaMantida"],
  ["2026-12-04", "nada"],
  ["2026-12-05", "metaBatida"],
  ["2026-12-06", "inativo"],
  ["2026-12-07", "ofensivaMantida"],
  ["2026-12-08", "metaBatida"],
  ["2026-12-09", "pendente"],
  ["2026-12-10", "futuro"],
]);

describe("estadoDaCelula", () => {
  it("mapeia os estados do domínio", () => {
    expect(estadoDaCelula("metaBatida")).toBe("meta");
    expect(estadoDaCelula("ofensivaMantida")).toBe("mantida");
    expect(estadoDaCelula("inativo")).toBe("folga");
    expect(estadoDaCelula("nada")).toBe("nada");
    expect(estadoDaCelula("pendente")).toBe("pendente");
    expect(estadoDaCelula("futuro")).toBe("futuro");
    expect(estadoDaCelula("antesDoInicio")).toBe("semDados");
    expect(estadoDaCelula(undefined)).toBe("semDados");
  });
});

describe("montarCalendario", () => {
  const linhas = montarCalendario("2026-12", historico, "2026-12-09");

  it("começa na segunda e completa as semanas", () => {
    expect(linhas).toHaveLength(5);
    expect(linhas[0]?.celulas[0]).toBeNull();
    expect(linhas[0]?.celulas[1]?.numero).toBe(1);
    expect(linhas.every((l) => l.celulas.length === 7)).toBe(true);
  });

  it("marca hoje e os estados das células", () => {
    const hoje = linhas[1]?.celulas[2];
    expect(hoje).toMatchObject({ numero: 9, ehHoje: true, estado: "pendente", faixa: null });
    expect(linhas[1]?.celulas[3]?.estado).toBe("futuro");
    expect(linhas[4]?.celulas[3]?.estado).toBe("semDados");
  });

  it("liga dias seguidos e deixa a folga no meio tracejada", () => {
    expect(linhas[0]?.faixas).toEqual([
      { inicio: 1, fim: 1, tipo: "anterior", tracejada: false, arredondaInicio: true, arredondaFim: false },
      { inicio: 2, fim: 2, tipo: "anterior", tracejada: true, arredondaInicio: false, arredondaFim: false },
      { inicio: 3, fim: 3, tipo: "anterior", tracejada: false, arredondaInicio: false, arredondaFim: true },
      { inicio: 5, fim: 5, tipo: "atual", tracejada: false, arredondaInicio: true, arredondaFim: false },
      { inicio: 6, fim: 6, tipo: "atual", tracejada: true, arredondaInicio: false, arredondaFim: true },
    ]);
  });

  it("a sequência que chega até hoje (pendente) é a atual, mesmo quebrando a linha", () => {
    expect(linhas[1]?.faixas).toEqual([
      { inicio: 0, fim: 1, tipo: "atual", tracejada: false, arredondaInicio: true, arredondaFim: true },
    ]);
  });

  it("dia mantido sozinho não ganha faixa", () => {
    const l = montarCalendario(
      "2026-12",
      dias([
        ["2026-12-01", "nada"],
        ["2026-12-02", "metaBatida"],
        ["2026-12-03", "nada"],
      ]),
      "2026-12-03",
    );
    expect(l[0]?.celulas[2]).toMatchObject({ estado: "meta", faixa: null });
    expect(l[0]?.faixas).toEqual([]);
  });

  it("sequência quebrada antes de hoje é anterior", () => {
    const l = montarCalendario(
      "2026-12",
      dias([
        ["2026-12-01", "ofensivaMantida"],
        ["2026-12-02", "ofensivaMantida"],
        ["2026-12-03", "nada"],
        ["2026-12-04", "pendente"],
      ]),
      "2026-12-04",
    );
    expect(l[0]?.faixas.map((f) => f.tipo)).toEqual(["anterior"]);
  });

  it("folga nas pontas não entra na faixa", () => {
    const l = montarCalendario(
      "2026-12",
      dias([
        ["2026-12-01", "inativo"],
        ["2026-12-02", "ofensivaMantida"],
        ["2026-12-03", "ofensivaMantida"],
        ["2026-12-04", "inativo"],
        ["2026-12-05", "pendente"],
      ]),
      "2026-12-05",
    );
    expect(l[0]?.faixas).toEqual([
      { inicio: 2, fim: 3, tipo: "atual", tracejada: false, arredondaInicio: true, arredondaFim: true },
    ]);
  });
});
