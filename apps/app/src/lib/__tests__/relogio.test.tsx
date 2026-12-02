import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { criarQueryClient } from "@/api/consultas";
import { type ApiDeDados, ContextoApiDeDados } from "@/api/dados";
import { exemploDoDia } from "@/dados/exemplo";
import { DadosProvider, useDados } from "@/estado/DadosProvider";
import { TemaProvider } from "@/tema/TemaProvider";

import { definirFusoDaConta, fusoDoUsuario, instanteNoFuso } from "../relogio";

const mockFeedback = { snackbar: jest.fn(), toast: jest.fn(), celebrar: jest.fn() };
jest.mock("@/ui/Feedback", () => ({ useFeedback: () => mockFeedback }));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);

afterEach(() => {
  definirFusoDaConta(null);
  jest.useRealTimers();
});

describe("instanteNoFuso", () => {
  it("dá o dia e a hora no fuso pedido, não no do aparelho", () => {
    const t = new Date("2026-12-03T02:30:00Z");
    expect(instanteNoFuso(t, "America/Sao_Paulo")).toEqual({ data: "2026-12-02", minutos: 23 * 60 + 30 });
    expect(instanteNoFuso(t, "Asia/Tokyo")).toEqual({ data: "2026-12-03", minutos: 11 * 60 + 30 });
    expect(instanteNoFuso(new Date("2026-12-02T03:00:00Z"), "America/Sao_Paulo")).toEqual({
      data: "2026-12-02",
      minutos: 0,
    });
  });

  it("fuso inválido cai no relógio do aparelho", () => {
    expect(instanteNoFuso(new Date(), "Nao/Existe").data).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("o fuso da conta, quando vier, troca o do aparelho num ponto só", () => {
    definirFusoDaConta("Asia/Tokyo");
    expect(fusoDoUsuario()).toBe("Asia/Tokyo");
    definirFusoDaConta(null);
    expect(fusoDoUsuario()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});

describe("DadosProvider com o relógio", () => {
  // Sem `base`, o DadosProvider busca o dia pelo TanStack Query (aqui, uma API falsa com o exemplo).
  const consultas = criarQueryClient();
  afterAll(() => consultas.clear());
  const api = { carregarHoje: (data: string) => Promise.resolve(exemploDoDia(data, 0)) } as unknown as ApiDeDados;
  const Envoltorio = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={consultas}>
      <ContextoApiDeDados.Provider value={api}>
        <TemaProvider>
          <DadosProvider>{children}</DadosProvider>
        </TemaProvider>
      </ContextoApiDeDados.Provider>
    </QueryClientProvider>
  );

  it("a hora anda e, à meia-noite no fuso do usuário, os dados passam para o dia novo", async () => {
    definirFusoDaConta("America/Sao_Paulo");
    jest.useFakeTimers({ now: new Date("2026-12-03T02:58:30Z") }); // 23:58:30 em São Paulo
    const { result } = await renderHook(() => useDados(), { wrapper: Envoltorio });
    // primeira carga: skeleton até o dia chegar
    await waitFor(() => expect(result.current?.dados).toMatchObject({ hoje: "2026-12-02", agoraMinutos: 23 * 60 + 58 }));

    await act(() => jest.advanceTimersByTime(60_000));
    expect(result.current.dados).toMatchObject({ hoje: "2026-12-02", agoraMinutos: 23 * 60 + 59 });

    await act(() => jest.advanceTimersByTime(60_000));
    // o dia anterior fica na tela até o novo chegar (sem skeleton na virada)
    await waitFor(() => expect(result.current.dados).toMatchObject({ hoje: "2026-12-03", agoraMinutos: 0 }));
    // Quinta: Carreira (seg, ter, qui, sex) volta a ser dia ativo no exemplo
    expect(result.current.habito("h-carreira")?.folgaHoje).toBe(false);
  });
});
