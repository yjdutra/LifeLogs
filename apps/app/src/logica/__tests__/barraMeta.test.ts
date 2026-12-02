import { calcularBarraMeta } from "../barraMeta";

describe("calcularBarraMeta", () => {
  it("tem um segmento por ponto da meta do hábito", () => {
    expect(calcularBarraMeta(0, 4).segmentos).toHaveLength(4);
    expect(calcularBarraMeta(0, 7).segmentos).toHaveLength(7);
    expect(calcularBarraMeta(2, 3).segmentos).toEqual([true, true, false]);
  });

  it("abaixo da meta diz quanto falta", () => {
    const b = calcularBarraMeta(3, 4);
    expect(b).toMatchObject({ metaBatida: false, falta: 1, extras: 0, rotulo: "3/4 · falta 1" });
  });

  it("na meta fica batida, sem extra", () => {
    expect(calcularBarraMeta(4, 4)).toMatchObject({ metaBatida: true, extras: 0, rotulo: "4/4" });
  });

  it("acima da meta enche tudo e conta os extras", () => {
    const b = calcularBarraMeta(6, 4);
    expect(b.segmentos).toEqual([true, true, true, true]);
    expect(b).toMatchObject({ metaBatida: true, extras: 2, falta: 0, rotulo: "4/4 · +2 extra" });
  });

  it("protege contra meta inválida e pontos negativos", () => {
    expect(calcularBarraMeta(-2, 0)).toMatchObject({ segmentos: [false], rotulo: "0/1 · falta 1" });
  });
});
