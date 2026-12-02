import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { criarQueryClient } from "@/api/consultas";
import { ContextoApiDeDados } from "@/api/dados";
import { apiLocal } from "@/api/local";
import Agenda from "@/app/(app)/(abas)/agenda";
import { exemploDoDia } from "@/dados/exemplo";
import type { Dados } from "@/dados/tipos";
import { DadosProvider } from "@/estado/DadosProvider";
import { TemaProvider } from "@/tema/TemaProvider";

/** Tela da Agenda (§3.3) com os dados de exemplo (API local); feedback e háptico trocados por espiões. */
jest.mock("expo-router", () => ({ router: { back: jest.fn(), replace: jest.fn(), canGoBack: () => false } }));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("@/ui/Feedback", () => ({ useFeedback: () => ({ snackbar: jest.fn(), toast: jest.fn(), celebrar: jest.fn() }) }));
jest.mock("@/lib/haptico", () => ({ haptico: { leve: jest.fn(), sucesso: jest.fn(), erro: jest.fn() } }));

let consultas = criarQueryClient();
beforeEach(() => {
  consultas = criarQueryClient();
});
afterEach(() => consultas.clear());

const arvore = (base: Dados) => (
  <QueryClientProvider client={consultas}>
    <ContextoApiDeDados.Provider value={apiLocal}>
      <TemaProvider>
        <DadosProvider base={base}>
          <Agenda />
        </DadosProvider>
      </TemaProvider>
    </ContextoApiDeDados.Provider>
  </QueryClientProvider>
);

describe("Agenda", () => {
  it("abre com hoje selecionado e a lista de hoje abaixo do calendário", async () => {
    await render(arvore(exemploDoDia("2026-12-02", 14 * 60)));
    expect(screen.getByText("Dezembro 2026")).toBeTruthy();
    expect(screen.getByLabelText(/^Quarta, 2 de dezembro, hoje/).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(screen.getByText("Quarta, 2 de dezembro")).toBeTruthy();
    expect(screen.queryByLabelText("Hoje")).toBeNull();
  });

  it("tocar num dia de outro mês troca o mês e o cabeçalho; Hoje volta", async () => {
    await render(arvore(exemploDoDia("2026-12-02", 14 * 60)));
    await fireEvent.press(screen.getByLabelText("Sexta, 1 de janeiro"));
    expect(screen.getByText("Janeiro 2027")).toBeTruthy();
    expect(screen.getByText("Sexta, 1 de janeiro")).toBeTruthy();
    // outro dia vem de GET /agenda/day (aqui, a API local)
    expect(await screen.findByText("Nada neste dia")).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("Hoje"));
    expect(screen.getByText("Dezembro 2026")).toBeTruthy();
    expect(screen.getByText("Quarta, 2 de dezembro")).toBeTruthy();
  });

  it("na virada do dia, quem olhava hoje passa para o dia novo e o mês dele", async () => {
    const { rerender } = await render(arvore(exemploDoDia("2026-12-31", 23 * 60)));
    expect(screen.getByText("Quinta, 31 de dezembro")).toBeTruthy();
    await rerender(arvore(exemploDoDia("2027-01-01", 0)));
    expect(screen.getByText("Janeiro 2027")).toBeTruthy();
    expect(screen.getByText("Sexta, 1 de janeiro")).toBeTruthy();
  });

  it("na virada do dia, quem escolheu outro dia continua nele", async () => {
    const { rerender } = await render(arvore(exemploDoDia("2026-12-02", 23 * 60)));
    await fireEvent.press(screen.getByLabelText(/^Quinta, 10 de dezembro/));
    await rerender(arvore(exemploDoDia("2026-12-03", 0)));
    expect(screen.getByText("Quinta, 10 de dezembro")).toBeTruthy();
  });
});
