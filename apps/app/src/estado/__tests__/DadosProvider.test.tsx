import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import type { ApiDeDados } from "@/api/dados";
import { ErroDaApi } from "@/api/erros";
import { dadosDeExemplo } from "@/dados/exemplo";
import type { Dados } from "@/dados/tipos";

import { DadosProvider, useDados } from "../DadosProvider";
import { chaveDaOcorrencia } from "../otimista";

/** Provider com o feedback e o háptico trocados por espiões. */
const mockFeedback = { snackbar: jest.fn(), toast: jest.fn(), celebrar: jest.fn() };
jest.mock("@/ui/Feedback", () => ({ useFeedback: () => mockFeedback }));
jest.mock("@/lib/haptico", () => ({ haptico: { leve: jest.fn(), sucesso: jest.fn(), erro: jest.fn() } }));

let baseAtual: Dados = dadosDeExemplo;
let apiAtual: ApiDeDados | undefined;
function Envoltorio({ children }: { children: ReactNode }) {
  return (
    <DadosProvider base={baseAtual} api={apiAtual}>
      {children}
    </DadosProvider>
  );
}
const montar = (base: Dados = dadosDeExemplo, api?: ApiDeDados) => {
  baseAtual = base;
  apiAtual = api;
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

/** A chave da ocorrência de hoje (02/12) de um item do exemplo. */
const k = (id: string, dia = "2026-12-02") => chaveDaOcorrencia(id, dia);

/** O dia seguinte, com as mesmas séries (ocorrências novas: mesma série, outra data original). */
const amanha = (ids: "novos" | "mesmos"): Dados => ({
  ...dadosDeExemplo,
  hoje: "2026-12-03",
  itens: dadosDeExemplo.itens.map((i) => {
    const id = ids === "novos" ? `${i.id}@2026-12-03` : i.id;
    return { ...i, id, chave: k(id, "2026-12-03"), dataOriginal: "2026-12-03", data: "2026-12-03", status: "pendente" };
  }),
});

beforeEach(() => jest.clearAllMocks());

describe("toque duplo rápido", () => {
  it("o 2º toque com o mesmo alvo (closure velha) não deixa um Desfazer que não desfaz", async () => {
    const { result } = await montar();
    await act(() => {
      result.current.definirStatus(k("i-podcast"), "concluida");
      result.current.definirStatus(k("i-podcast"), "concluida");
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
      result.current.definirStatus(k("i-podcast"), "concluida");
      result.current.definirStatus(k("i-podcast"), "pendente");
    });
    expect(result.current.dados).toEqual(dadosDeExemplo);
  });
});

describe("celebração da meta (§8.4)", () => {
  it("uma vez por hábito por dia: desfazer e refazer não repete", async () => {
    const { result } = await montar();
    await act(() => result.current.definirStatus(k("i-podcast"), "concluida"));
    // item com dois hábitos: só Inglês bate a meta; Saúde só mantém a ofensiva
    expect(celebracoes()).toEqual(["Meta batida em Inglês!"]);
    expect(mockFeedback.toast).toHaveBeenCalledWith("Ofensiva mantida · 5 dias em Saúde");

    await act(() => ultimoDesfazer()());
    expect(pontos(result, "h-ingles")).toBe(3);
    await act(() => result.current.definirStatus(k("i-podcast"), "concluida"));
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
    await act(() => result.current.definirStatus(k("i-podcast"), "concluida"));
    expect(celebracoes()).toHaveLength(1);

    baseAtual = amanha("novos");
    await rerender({});
    expect(result.current.dados.hoje).toBe("2026-12-03");
    await act(() => result.current.definirStatus(k("i-podcast@2026-12-03", "2026-12-03"), "concluida"));
    expect(celebracoes()).toEqual(["Meta batida em Inglês!", "Meta batida em Inglês!"]);
  });

  // Numa série, a ocorrência de amanhã tem o mesmo id (chave do domínio = itemId +
  // dataOriginal): o toque local é guardado por item + dia, e o de ontem não vaza.
  it("virada de dia: toque local de ontem não vaza para a ocorrência de hoje da mesma série", async () => {
    const { result, rerender } = await montar();
    await act(() => result.current.definirStatus(k("i-podcast"), "concluida"));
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
      primeiro = result.current.definirStatus(k("i-podcast"), "concluida");
      segundo = result.current.definirStatus(k("i-podcast"), "concluida");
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

describe("toques vão à API (fila por ocorrência, erro volta atrás)", () => {
  /** Uma API falsa: cada chamada fica pendente até o teste resolver ou recusar. */
  function apiFalsa() {
    const chamadas: { nome: string; args: unknown[]; resolver: (v: unknown) => void; recusar: (e: unknown) => void }[] = [];
    const pendente =
      (nome: string) =>
      (...args: unknown[]) =>
        new Promise((resolver, recusar) => chamadas.push({ nome, args, resolver, recusar }));
    const api = {
      registrar: pendente("registrar"),
      registrarAvulso: pendente("registrarAvulso"),
      desfazerAvulso: pendente("desfazerAvulso"),
      descreverAvulso: pendente("descreverAvulso"),
    } as unknown as ApiDeDados;
    return { api, chamadas };
  }
  const regra = new ErroDaApi("http", { status: 422, code: "RULE_VIOLATION", message: "Não dá para concluir no futuro." });

  it("concluir chama PUT do registro com item e data original; erro de regra volta atrás com a mensagem do servidor", async () => {
    const { api, chamadas } = apiFalsa();
    const { result } = await montar(dadosDeExemplo, api);
    await act(() => result.current.definirStatus(k("i-podcast"), "concluida"));
    expect(status(result, "i-podcast")).toBe("concluida");
    await waitFor(() => expect(chamadas).toHaveLength(1));
    expect(chamadas[0]).toMatchObject({ nome: "registrar", args: ["i-podcast", "2026-12-02", "concluida"] });

    await act(async () => chamadas[0]!.recusar(regra));
    expect(status(result, "i-podcast")).toBe("pendente");
    expect(pontos(result, "h-ingles")).toBe(3);
    expect(mockFeedback.toast).toHaveBeenLastCalledWith("Não dá para concluir no futuro.");
  });

  it("concluir e Desfazer rápido chegam ao servidor em ordem (o 2º só sai depois do 1º)", async () => {
    const { api, chamadas } = apiFalsa();
    const { result } = await montar(dadosDeExemplo, api);
    await act(() => result.current.definirStatus(k("i-podcast"), "concluida"));
    await act(() => ultimoDesfazer()());
    await waitFor(() => expect(chamadas).toHaveLength(1));
    expect(chamadas[0]!.args[2]).toBe("concluida");

    await act(async () => chamadas[0]!.resolver({ item: dadosDeExemplo.itens[0], habitos: [] }));
    await waitFor(() => expect(chamadas).toHaveLength(2));
    expect(chamadas[1]!.args[2]).toBe("pendente");
    // a resposta do 1º (já superado) não muda a tela; vale o último toque
    expect(status(result, "i-podcast")).toBe("pendente");
  });

  it("sem conexão: o toque volta atrás e avisa (a fila offline ainda não existe)", async () => {
    const { api, chamadas } = apiFalsa();
    const { result } = await montar(dadosDeExemplo, api);
    await act(() => result.current.definirStatus(k("i-academia"), "fui"));
    await waitFor(() => expect(chamadas).toHaveLength(1));
    await act(async () => chamadas[0]!.recusar(new ErroDaApi("rede")));
    expect(status(result, "i-academia")).toBe("pendente");
    expect(mockFeedback.toast).toHaveBeenLastCalledWith("Sem conexão · tente de novo quando voltar");
  });

  it("a resposta do servidor celebra a meta que o otimista não previu", async () => {
    const { api, chamadas } = apiFalsa();
    const { result } = await montar(dadosDeExemplo, api);
    await act(() => result.current.definirStatus(k("i-flashcards"), "concluida"));
    expect(celebracoes()).toEqual(["Meta batida em Inglês!"]);
    // o servidor confirma; a meta de Saúde (que o otimista não via) também chega
    const saude = { ...result.current.habito("h-saude")!, bateuMeta: true };
    await waitFor(() => expect(chamadas).toHaveLength(1));
    await act(async () => chamadas[0]!.resolver({ item: dadosDeExemplo.itens[0], habitos: [saude] }));
    expect(celebracoes()).toEqual(["Meta batida em Inglês!", "Meta batida em Saúde!"]);
  });

  it("avulso: POST, e o Desfazer apaga no servidor com o id que ele devolveu", async () => {
    const { api, chamadas } = apiFalsa();
    const { result } = await montar(dadosDeExemplo, api);
    await act(() => result.current.registrarAvulso("h-saude", "media"));
    expect(pontos(result, "h-saude")).toBe(2);
    const desfazer = ultimoDesfazer();
    await waitFor(() => expect(chamadas).toHaveLength(1));
    expect(chamadas[0]).toMatchObject({ nome: "registrarAvulso", args: ["h-saude", "media", undefined] });

    await act(() => desfazer());
    expect(pontos(result, "h-saude")).toBe(0);
    await act(async () => chamadas[0]!.resolver({ id: "entrada-1", habito: result.current.habito("h-saude") }));
    await waitFor(() => expect(chamadas).toHaveLength(2));
    expect(chamadas[1]).toMatchObject({ nome: "desfazerAvulso", args: ["h-saude", "entrada-1"] });
  });

  it("avulso recusado some e avisa", async () => {
    const { api, chamadas } = apiFalsa();
    const { result } = await montar(dadosDeExemplo, api);
    await act(() => result.current.registrarAvulso("h-saude", "dificil"));
    await waitFor(() => expect(chamadas).toHaveLength(1));
    await act(async () => chamadas[0]!.recusar(new ErroDaApi("http", { status: 500, code: "INTERNAL_ERROR" })));
    expect(pontos(result, "h-saude")).toBe(0);
    expect(mockFeedback.toast).toHaveBeenLastCalledWith("Não foi possível concluir · Tentar de novo");
  });
});
