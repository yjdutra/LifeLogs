import { dadosDeExemplo } from "@/dados/exemplo";

import { resumirDia } from "../progresso";

describe("resumirDia", () => {
  it("ignora hábitos de folga e não deixa extras passarem da meta", () => {
    // exemplo: Inglês 3/4, Saúde 0/4, Leitura 4/3 (1 extra), Carreira de folga
    const r = resumirDia(dadosDeExemplo.habitos);
    expect(r).toMatchObject({ ativos: 3, comOfensiva: 2, comMeta: 1, todosDeFolga: false });
    expect(r.progresso).toBeCloseTo(6 / 11);
  });

  it("todos de folga", () => {
    const folga = dadosDeExemplo.habitos.map((h) => ({ ...h, folgaHoje: true }));
    expect(resumirDia(folga)).toMatchObject({ ativos: 0, progresso: 0, todosDeFolga: true });
  });
});
