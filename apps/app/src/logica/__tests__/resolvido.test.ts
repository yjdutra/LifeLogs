import { dadosDeExemplo, extrasDeExemplo } from "@/dados/exemplo";

import { estadoNoHistorico, estaPendente, estaResolvido, textoDeOntem } from "../resolvido";

describe("resolvido (mesma regra em Hoje e Agenda)", () => {
  it("concluída, fui e não fui resolvem; cancelado não é pendente nem resolvido", () => {
    expect(["concluida", "fui", "naoFui"].every((s) => estaResolvido(s as never))).toBe(true);
    expect(estaResolvido("pendente")).toBe(false);
    expect(estaResolvido("cancelado")).toBe(false);
    expect(estaPendente("cancelado")).toBe(false);
    expect(estaPendente("pendente")).toBe(true);
  });
});

describe("card 'Fechar ontem'", () => {
  it("plural e singular, e some com 0/0", () => {
    expect(textoDeOntem({ checkInsPendentes: 1, faltaram: 2 })).toBe("Ontem: 1 check-in pendente · 2 faltaram");
    expect(textoDeOntem({ checkInsPendentes: 2, faltaram: 1 })).toBe("Ontem: 2 check-ins pendentes · 1 faltou");
    expect(textoDeOntem({ checkInsPendentes: 0, faltaram: 3 })).toBe("Ontem: 3 faltaram");
    expect(textoDeOntem({ checkInsPendentes: 0, faltaram: 0 })).toBeNull();
    expect(textoDeOntem(null)).toBeNull();
  });

  it("a folha Dia de ontem usa o estado do histórico", () => {
    const dias = extrasDeExemplo.get("geral")?.historico.flatMap((m) => m.dias) ?? [];
    expect(estadoNoHistorico(dias, "2026-12-01")).toBe("metaBatida");
    expect(estadoNoHistorico(dias, "1999-01-01")).toBe("nada");
  });
});

describe("exemplo: semana como o domínio", () => {
  it("Carreira (seg, ter, qui, sex) tem 4 dias ativos na semana, não 6", () => {
    const c = dadosDeExemplo.habitos.find((h) => h.id === "h-carreira");
    expect(c?.semana.diasAtivos).toBe(4);
    expect(c?.folgaHoje).toBe(true);
  });
});
