import type { DiaDoHistorico, EstadoDoDia } from "@/dados/tipos";

import { montarCalendario } from "../calendario";
import { motivacaoGeral } from "../motivacional";

const dias = (pares: [string, EstadoDoDia][]): DiaDoHistorico[] =>
  pares.map(([data, estado]) => ({ data, estado }));

const celula = (linhas: ReturnType<typeof montarCalendario>, data: string) =>
  linhas.flatMap((l) => l.celulas).find((c) => c?.data === data);

describe("faixa contínua: casos de borda", () => {
  it("sequência que vem do mês anterior continua atual, mesmo com 1 dia no mês", () => {
    const l = montarCalendario(
      "2026-12",
      dias([
        ["2026-11-28", "ofensivaMantida"],
        ["2026-11-29", "metaBatida"],
        ["2026-11-30", "ofensivaMantida"],
        ["2026-12-01", "metaBatida"],
        ["2026-12-02", "pendente"],
      ]),
      "2026-12-02",
    );
    expect(celula(l, "2026-12-01")).toMatchObject({ estado: "meta", faixa: "atual" });
    expect(l[0]?.faixas).toEqual([
      { inicio: 1, fim: 1, tipo: "atual", tracejada: false, arredondaInicio: true, arredondaFim: true },
    ]);
  });

  it("hoje já mantido entra na sequência atual", () => {
    const l = montarCalendario(
      "2026-12",
      dias([
        ["2026-12-01", "ofensivaMantida"],
        ["2026-12-02", "metaBatida"],
      ]),
      "2026-12-02",
    );
    expect(celula(l, "2026-12-02")).toMatchObject({ ehHoje: true, faixa: "atual" });
  });

  it("hoje de folga não quebra a sequência que terminou ontem", () => {
    const l = montarCalendario(
      "2026-12",
      dias([
        ["2026-12-01", "ofensivaMantida"],
        ["2026-12-02", "ofensivaMantida"],
        ["2026-12-03", "inativo"],
      ]),
      "2026-12-03",
    );
    expect(celula(l, "2026-12-02")?.faixa).toBe("atual");
    expect(celula(l, "2026-12-03")).toMatchObject({ estado: "folga", faixa: null });
  });

  it("dia sem dado no histórico quebra a sequência (não inventa continuidade)", () => {
    const l = montarCalendario(
      "2026-12",
      dias([
        ["2026-12-01", "ofensivaMantida"],
        ["2026-12-02", "ofensivaMantida"],
        // 2026-12-03 ausente
        ["2026-12-04", "ofensivaMantida"],
        ["2026-12-05", "ofensivaMantida"],
      ]),
      "2026-12-05",
    );
    expect(celula(l, "2026-12-02")?.faixa).toBe("anterior");
    expect(celula(l, "2026-12-03")).toMatchObject({ estado: "semDados", faixa: null });
    expect(celula(l, "2026-12-05")?.faixa).toBe("atual");
  });

  it("folga no domingo dentro da sequência: a faixa quebra a linha tracejada só no domingo", () => {
    const l = montarCalendario(
      "2026-12",
      dias([
        ["2026-12-05", "ofensivaMantida"], // sábado
        ["2026-12-06", "inativo"], // domingo
        ["2026-12-07", "ofensivaMantida"], // segunda
        ["2026-12-08", "pendente"],
      ]),
      "2026-12-08",
    );
    expect(l[0]?.faixas).toEqual([
      { inicio: 5, fim: 5, tipo: "atual", tracejada: false, arredondaInicio: true, arredondaFim: false },
      { inicio: 6, fim: 6, tipo: "atual", tracejada: true, arredondaInicio: false, arredondaFim: true },
    ]);
    expect(l[1]?.faixas).toEqual([
      { inicio: 0, fim: 0, tipo: "atual", tracejada: false, arredondaInicio: true, arredondaFim: true },
    ]);
  });

  it("antes do início do hábito é célula sem dados e quebra a faixa", () => {
    const l = montarCalendario(
      "2026-12",
      dias([
        ["2026-12-01", "antesDoInicio"],
        ["2026-12-02", "ofensivaMantida"],
        ["2026-12-03", "ofensivaMantida"],
      ]),
      "2026-12-03",
    );
    expect(celula(l, "2026-12-01")).toMatchObject({ estado: "semDados", faixa: null });
    expect(celula(l, "2026-12-02")?.faixa).toBe("atual");
  });
});

describe("motivacaoGeral com hábito de folga", () => {
  // níveis como o domínio daria: Carreira, de folga, manteve a própria ofensiva com 3 pontos
  const h = (nome: string, pontos: number, folga = false) => ({
    meta: 4,
    ofensiva: 5,
    nome,
    pontos,
    folga,
    mantida: pontos > 0,
    bateuMeta: pontos >= 4,
  });

  it("ponto só em hábito de folga não garante a ofensiva geral", () => {
    expect(motivacaoGeral([h("Inglês", 0), h("Carreira", 3, true)], 34)).toMatchObject({
      titulo: "Nada ainda hoje",
      subtitulo: "1 item mantém sua ofensiva de 34 dias",
    });
  });
});
