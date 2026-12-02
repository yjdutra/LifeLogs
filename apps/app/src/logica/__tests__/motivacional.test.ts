import { motivacaoDoHabito, motivacaoGeral } from "../motivacional";

const base = { meta: 4, ofensiva: 12, folga: false, nome: "Inglês" };
/** Entrada com os níveis que o domínio daria para estes pontos. */
const e = (pontos: number, extra: Partial<typeof base> = {}) => {
  const b = { ...base, ...extra };
  return { ...b, pontos, mantida: pontos > 0, bateuMeta: pontos >= b.meta };
};

describe("motivacaoDoHabito", () => {
  it("segue a tabela da especificação", () => {
    expect(motivacaoDoHabito(e(0))).toEqual({
      expressao: "sonolenta",
      titulo: "Nada ainda hoje",
      subtitulo: "1 item mantém sua ofensiva de 12 dias",
    });
    expect(motivacaoDoHabito(e(2))).toMatchObject({
      expressao: "neutra",
      titulo: "Ofensiva garantida",
      subtitulo: "Faltam 2 pontos para a meta",
    });
    expect(motivacaoDoHabito(e(3)).subtitulo).toBe("Falta 1 ponto para a meta");
    expect(motivacaoDoHabito(e(4))).toMatchObject({
      expressao: "feliz",
      titulo: "Meta batida!",
      subtitulo: "Dia completo em Inglês",
    });
    expect(motivacaoDoHabito(e(6))).toMatchObject({
      titulo: "Acima da meta",
      subtitulo: "+2 extras no histórico",
    });
    expect(motivacaoDoHabito(e(0, { folga: true }))).toMatchObject({
      expressao: "sonolenta",
      titulo: "Dia de folga",
    });
  });

  it("sem ofensiva convida a começar uma", () => {
    expect(motivacaoDoHabito(e(0, { ofensiva: 0 })).subtitulo).toBe(
      "1 item começa uma ofensiva",
    );
  });
});

describe("motivacaoGeral", () => {
  const h = (nome: string, pontos: number, folga = false) => e(pontos, { nome, folga });

  it("aponta o único hábito que falta", () => {
    expect(motivacaoGeral([h("Inglês", 3), h("Leitura", 4)], 30).subtitulo).toBe(
      "Falta 1 ponto para a meta em Inglês",
    );
  });

  it("conta hábitos com meta e ignora os de folga", () => {
    expect(motivacaoGeral([h("A", 1), h("B", 2), h("C", 4), h("D", 0, true)], 3).subtitulo).toBe(
      "1 de 3 hábitos com meta",
    );
    expect(motivacaoGeral([h("A", 4), h("D", 0, true)], 3).titulo).toBe("Meta batida!");
    expect(motivacaoGeral([h("D", 0, true)], 3).titulo).toBe("Dia de folga");
  });
});

describe("níveis vêm dos campos de estado, não dos pontos", () => {
  it("'Ofensiva garantida' e 'Meta batida!' seguem mantida/bateuMeta", () => {
    // o domínio ainda não confirmou a meta (pontos 4, bateuMeta false): não celebra antes da hora
    expect(motivacaoDoHabito({ ...e(4), bateuMeta: false }).titulo).toBe("Ofensiva garantida");
    // meta por outra regra do domínio (ex.: meta ajustada) com 3 pontos
    expect(motivacaoDoHabito({ ...e(3), bateuMeta: true }).titulo).toBe("Meta batida!");
    expect(motivacaoDoHabito({ ...e(0), mantida: true }).titulo).toBe("Ofensiva garantida");
  });

  it("no geral, os níveis de dados.geral valem sobre os dos hábitos", () => {
    const hs = [e(4, { nome: "A" }), e(1, { nome: "B" })];
    expect(motivacaoGeral(hs, 3, { mantida: true, bateuMeta: true }).titulo).toBe("Meta batida!");
    expect(motivacaoGeral(hs, 3, { mantida: false, bateuMeta: false }).titulo).toBe("Nada ainda hoje");
  });
});
