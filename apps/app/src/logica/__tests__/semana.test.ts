import { bolinhasDaSemana, estadoDaBolinha } from "../semana";

describe("BolinhasSemana", () => {
  it("mapeia cada estado do domínio para o visual da especificação", () => {
    expect(estadoDaBolinha("metaBatida")).toBe("meta");
    expect(estadoDaBolinha("ofensivaMantida")).toBe("mantida");
    expect(estadoDaBolinha("nada")).toBe("nada");
    expect(estadoDaBolinha("inativo")).toBe("folga");
    expect(estadoDaBolinha("pendente")).toBe("hojePendente");
    expect(estadoDaBolinha("futuro")).toBe("futuro");
    expect(estadoDaBolinha("antesDoInicio")).toBe("futuro");
  });

  it("monta sete dias começando na segunda", () => {
    const b = bolinhasDaSemana(["metaBatida", "ofensivaMantida", "pendente"]);
    expect(b.map((x) => x.letra).join("")).toBe("STQQSSD");
    expect(b.map((x) => x.estado)).toEqual([
      "meta",
      "mantida",
      "hojePendente",
      "futuro",
      "futuro",
      "futuro",
      "futuro",
    ]);
  });
});
