import { dadosDeExemplo as base } from "@/dados/exemplo";
import { datasDoMes } from "@/lib/datas";

import { chaveDoToque, derivar, ESTADO_LOCAL_VAZIO, type EstadoLocal } from "../otimista";

/** Toques locais de hoje, por id do item (a chave real é item + dia). */
const toques = (porItem: Record<string, EstadoLocal["status"][string]>): EstadoLocal["status"] =>
  Object.fromEntries(Object.entries(porItem).map(([id, s]) => [chaveDoToque(id, base.hoje), s]));

const habito = (d: typeof base, id: string) => {
  const h = d.habitos.find((x) => x.id === id);
  if (!h) throw new Error(id);
  return h;
};

describe("dados de exemplo", () => {
  it("têm um código por dia em cada mês", () => {
    for (const m of [...base.geral.historico, ...base.habitos.flatMap((h) => h.historico)]) {
      expect(m.dias).toHaveLength(datasDoMes(m.mes).length);
    }
  });

  it("têm ao menos um item que conta para dois hábitos", () => {
    expect(base.itens.some((i) => i.vinculos.length >= 2)).toBe(true);
  });
});

describe("derivar (atualização otimista)", () => {
  it("sem toque local devolve os dados do servidor", () => {
    expect(derivar(base, ESTADO_LOCAL_VAZIO)).toBe(base);
  });

  it("concluir um item com dois hábitos soma em cada um", () => {
    const local: EstadoLocal = { status: toques({ "i-podcast": "concluida" }), avulsos: [] };
    const d = derivar(base, local);
    const ingles = habito(d, "h-ingles");
    const saude = habito(d, "h-saude");
    expect(ingles.pontosHoje).toBe(4);
    expect(ingles.semana.estados[2]).toBe("metaBatida");
    expect(ingles.semana.diasComMeta).toBe(habito(base, "h-ingles").semana.diasComMeta + 1);
    expect(saude.pontosHoje).toBe(2);
    // ofensiva de Saúde passa a mantida hoje e soma 1 dia
    expect(saude.ofensiva).toMatchObject({ mantidaHoje: true, dias: 5 });
    expect(d.itens.find((i) => i.id === "i-podcast")?.status).toBe("concluida");
  });

  it("desfazer (tirar o toque local) volta ao servidor", () => {
    const d = derivar(base, { status: toques({ "i-podcast": "pendente" }), avulsos: [] });
    expect(habito(d, "h-saude")).toEqual(habito(base, "h-saude"));
  });

  it("'não fui' não pontua; desmarcar um item já concluído tira os pontos", () => {
    const naoFui = derivar(base, { status: toques({ "i-academia": "naoFui" }), avulsos: [] });
    expect(habito(naoFui, "h-saude").pontosHoje).toBe(0);
    const desmarcado = derivar(base, { status: toques({ "i-leitura": "pendente" }), avulsos: [] });
    const leitura = habito(desmarcado, "h-leitura");
    expect(leitura.pontosHoje).toBe(1);
    expect(leitura.ofensiva.mantidaHoje).toBe(true);
  });

  it("registro avulso soma no hábito e atualiza o mês", () => {
    const d = derivar(base, {
      status: {},
      avulsos: [{ id: "a1", data: base.hoje, habitoId: "h-saude", nivel: "dificil", pontos: 3 }],
    });
    const saude = habito(d, "h-saude");
    expect(saude.pontosHoje).toBe(3);
    const dez = saude.historico.find((m) => m.mes === "2026-12");
    const dezBase = habito(base, "h-saude").historico.find((m) => m.mes === "2026-12");
    expect(dez?.diasMantidos).toBe((dezBase?.diasMantidos ?? 0) + 1);
    expect(dez?.dias[1]?.estado).toBe("ofensivaMantida");
  });
});
