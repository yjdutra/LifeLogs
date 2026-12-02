import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { dadosDeExemplo } from "@/dados/exemplo";
import type { Dados } from "@/dados/tipos";

import { DadosProvider, useDados } from "../DadosProvider";

/** Provider com o feedback e o háptico trocados por espiões. */
const mockFeedback = { snackbar: jest.fn(), toast: jest.fn(), celebrar: jest.fn() };
jest.mock("@/ui/Feedback", () => ({ useFeedback: () => mockFeedback }));
jest.mock("@/lib/haptico", () => ({ haptico: { leve: jest.fn(), sucesso: jest.fn(), erro: jest.fn() } }));

let baseAtual: Dados = dadosDeExemplo;
function Envoltorio({ children }: { children: ReactNode }) {
  return <DadosProvider base={baseAtual}>{children}</DadosProvider>;
}
const montar = (base: Dados = dadosDeExemplo) => {
  baseAtual = base;
  return renderHook(() => useDados(), { wrapper: Envoltorio });
};

type Resultado = Awaited<ReturnType<typeof montar>>["result"];
const status = (r: Resultado, id: string) => r.current.dados.itens.find((i) => i.id === id)?.status;
const pontos = (r: Resultado, id: string) => r.current.habito(id)?.pontosHoje;
const ultimoDesfazer = (): (() => void) => {
  const chamada = mockFeedback.snackbar.mock.calls.at(-1) as [string, { aoTocar: () => void }?] | undefined;
  const f = chamada?.[1]?.aoTocar;
  if (!f) throw new Error("sem snackbar com Desfazer");
  return f;
};
const celebracoes = () => mockFeedback.celebrar.mock.calls.map((c) => (c[0] as { titulo: string }).titulo);

/** O dia seguinte, com as mesmas séries (ocorrências novas). */
const amanha = (ids: "novos" | "mesmos"): Dados => ({
  ...dadosDeExemplo,
  hoje: "2026-12-03",
  itens: dadosDeExemplo.itens.map((i) => ({
    ...i,
    id: ids === "novos" ? `${i.id}@2026-12-03` : i.id,
    status: "pendente",
  })),
});

beforeEach(() => jest.clearAllMocks());

describe("toque duplo rápido", () => {
  it("o 2º toque com o mesmo alvo (closure velha) não deixa um Desfazer que não desfaz", async () => {
    const { result } = await montar();
    await act(() => {
      result.current.definirStatus("i-podcast", "concluida");
      result.current.definirStatus("i-podcast", "concluida");
    });
    expect(status(result, "i-podcast")).toBe("concluida");
    expect(pontos(result, "h-ingles")).toBe(4);

    await act(() => ultimoDesfazer()());
    expect(status(result, "i-podcast")).toBe("pendente");
    expect(pontos(result, "h-ingles")).toBe(3);
    expect(pontos(result, "h-saude")).toBe(0);
  });

  it("concluir e desmarcar em seguida termina como começou", async () => {
    const { result } = await montar();
    await act(() => {
      result.current.definirStatus("i-podcast", "concluida");
      result.current.definirStatus("i-podcast", "pendente");
    });
    expect(result.current.dados).toEqual(dadosDeExemplo);
  });
});

describe("celebração da meta (§8.4)", () => {
  it("uma vez por hábito por dia: desfazer e refazer não repete", async () => {
    const { result } = await montar();
    await act(() => result.current.definirStatus("i-podcast", "concluida"));
    // item com dois hábitos: só Inglês bate a meta; Saúde só mantém a ofensiva
    expect(celebracoes()).toEqual(["Meta batida em Inglês!"]);
    expect(mockFeedback.toast).toHaveBeenCalledWith("Ofensiva mantida · 5 dias em Saúde");

    await act(() => ultimoDesfazer()());
    expect(pontos(result, "h-ingles")).toBe(3);
    await act(() => result.current.definirStatus("i-podcast", "concluida"));
    expect(celebracoes()).toEqual(["Meta batida em Inglês!"]);
  });

  it("registro avulso que bate a meta celebra uma vez, mesmo desfeito e refeito", async () => {
    const { result } = await montar();
    await act(() => result.current.registrarAvulso("h-saude", "dificil"));
    await act(() => result.current.registrarAvulso("h-saude", "facil"));
    expect(pontos(result, "h-saude")).toBe(4);
    expect(celebracoes()).toEqual(["Meta batida em Saúde!"]);
    await act(() => ultimoDesfazer()());
    expect(pontos(result, "h-saude")).toBe(3);
    await act(() => result.current.registrarAvulso("h-saude", "facil"));
    expect(celebracoes()).toEqual(["Meta batida em Saúde!"]);
  });

  it("virada de dia: no dia seguinte o mesmo hábito celebra de novo", async () => {
    const { result, rerender } = await montar();
    await act(() => result.current.definirStatus("i-podcast", "concluida"));
    expect(celebracoes()).toHaveLength(1);

    baseAtual = amanha("novos");
    await rerender({});
    expect(result.current.dados.hoje).toBe("2026-12-03");
    await act(() => result.current.definirStatus("i-podcast@2026-12-03", "concluida"));
    expect(celebracoes()).toEqual(["Meta batida em Inglês!", "Meta batida em Inglês!"]);
  });

  // Numa série, a ocorrência de amanhã tem o mesmo id (chave do domínio = itemId +
  // dataOriginal): o toque local é guardado por item + dia, e o de ontem não vaza.
  it("virada de dia: toque local de ontem não vaza para a ocorrência de hoje da mesma série", async () => {
    const { result, rerender } = await montar();
    await act(() => result.current.definirStatus("i-podcast", "concluida"));
    baseAtual = amanha("mesmos");
    await rerender({});
    expect(status(result, "i-podcast")).toBe("pendente");
    expect(pontos(result, "h-ingles")).toBe(3);
  });

  it("virada de dia: avulso de ontem não soma no dia novo", async () => {
    const { result, rerender } = await montar();
    await act(() => result.current.registrarAvulso("h-saude", "dificil"));
    expect(pontos(result, "h-saude")).toBe(3);
    baseAtual = amanha("mesmos");
    await rerender({});
    expect(pontos(result, "h-saude")).toBe(0);
  });
});

describe("definirStatus diz se mudou", () => {
  it("o 2º toque igual devolve false (a tela não repete o +pontos)", async () => {
    const { result } = await montar();
    let primeiro = false;
    let segundo = true;
    await act(() => {
      primeiro = result.current.definirStatus("i-podcast", "concluida");
      segundo = result.current.definirStatus("i-podcast", "concluida");
    });
    expect([primeiro, segundo]).toEqual([true, false]);
    expect(mockFeedback.snackbar).toHaveBeenCalledTimes(1);
  });
});

describe("registro avulso (§3.5)", () => {
  it("snackbar com 'Desfazer' e 'Adicionar descrição'; a descrição fica no registro", async () => {
    const { result } = await montar();
    await act(() => result.current.registrarAvulso("h-saude", "media"));
    const [texto, desfazer, extra] = mockFeedback.snackbar.mock.calls.at(-1) as [
      string,
      { texto: string },
      { texto: string; aoTocar: () => void },
    ];
    expect([texto, desfazer.texto, extra.texto]).toEqual(["+2 em Saúde", "Desfazer", "Adicionar descrição"]);

    await act(() => extra.aoTocar());
    expect(result.current.avulsoParaDescrever).toMatchObject({ habitoNome: "Saúde", pontos: 2 });
    await act(() => result.current.descreverAvulso("  corri 30 min "));
    expect(result.current.avulsoParaDescrever).toBeNull();
    await act(() => extra.aoTocar());
    expect(result.current.avulsoParaDescrever?.descricao).toBe("corri 30 min");
  });
});

describe("níveis lidos dos campos de estado (bateuMeta)", () => {
  it("só celebra quando bateuMeta passa a true, não pelos pontos", async () => {
    // servidor: Inglês 4/4 mas sem meta confirmada (ex.: um ponto ainda em revisão)
    const base: Dados = {
      ...dadosDeExemplo,
      habitos: dadosDeExemplo.habitos.map((h) => (h.id === "h-ingles" ? { ...h, pontosHoje: 4 } : h)),
    };
    const { result } = await montar(base);
    expect(result.current.habito("h-ingles")?.bateuMeta).toBe(false);
    await act(() => result.current.registrarAvulso("h-ingles", "facil"));
    // o toque local estima de novo: 5 ≥ 4 bate a meta, e aí celebra
    expect(result.current.habito("h-ingles")?.bateuMeta).toBe(true);
    expect(celebracoes()).toEqual(["Meta batida em Inglês!"]);
  });
});
