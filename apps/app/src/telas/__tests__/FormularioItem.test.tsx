import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { criarQueryClient } from "@/api/consultas";
import { ContextoApiDeDados } from "@/api/dados";
import { apiLocal as apiDeDados, redefinirLocal } from "@/api/local";
import type { Item } from "@/dados/tipos";
import { DadosProvider, useDados } from "@/estado/DadosProvider";
import { FolhaFormulario } from "@/folhas/FormularioItem";
import { TemaProvider } from "@/tema/TemaProvider";
import { Texto } from "@/ui/Texto";

/** Formulário do item (§3.10) ligado ao TanStack Query e à API local (dados de exemplo, só em teste). */
jest.mock("expo-router", () => ({ router: { back: jest.fn(), replace: jest.fn(), canGoBack: () => false } }));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
const mockFeedback = { snackbar: jest.fn(), toast: jest.fn(), celebrar: jest.fn() };
jest.mock("@/ui/Feedback", () => ({ useFeedback: () => mockFeedback }));
jest.mock("@/lib/haptico", () => ({ haptico: { leve: jest.fn(), sucesso: jest.fn(), erro: jest.fn() } }));

function Titulos() {
  const { dados } = useDados();
  return <Texto testID="titulos">{dados.itens.map((i) => i.titulo).join("|")}</Texto>;
}

// Um cliente por teste; `clear` no fim tira os timers de coleta do cache (senão o Jest não sai).
let consultas = criarQueryClient();

function Com({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={consultas}>
      <ContextoApiDeDados.Provider value={apiDeDados}>
        <TemaProvider>
          <DadosProvider>
            {children}
            <Titulos />
          </DadosProvider>
        </TemaProvider>
      </ContextoApiDeDados.Provider>
    </QueryClientProvider>
  );
}

const titulos = () => String(screen.getByTestId("titulos").props.children).split("|");

beforeEach(() => {
  redefinirLocal();
  consultas = criarQueryClient();
  jest.clearAllMocks();
});
afterEach(() => {
  consultas.clear();
  jest.restoreAllMocks();
});

describe("Formulário do item: criar", () => {
  it("sem título não cria e mostra o erro inline", async () => {
    const fechar = jest.fn();
    const criar = jest.spyOn(apiDeDados, "criarItem");
    await render(
      <Com>
        <FolhaFormulario visivel aoFechar={fechar} />
      </Com>,
    );
    await fireEvent.press(await screen.findByLabelText("Criar"));
    expect(screen.getByText("Dê um título")).toBeTruthy();
    expect(criar).not.toHaveBeenCalled();
    expect(fechar).not.toHaveBeenCalled();
  });

  it("Enter com só o título cria uma atividade de hoje sem hora, que aparece no dia", async () => {
    const fechar = jest.fn();
    const criar = jest.spyOn(apiDeDados, "criarItem");
    await render(
      <Com>
        <FolhaFormulario visivel aoFechar={fechar} />
      </Com>,
    );
    await fireEvent.changeText(await screen.findByLabelText("Título"), "Comprar pão");
    await fireEvent(screen.getByLabelText("Título"), "submitEditing");
    await waitFor(() => expect(fechar).toHaveBeenCalled());
    expect(criar.mock.calls[0]?.[0]).toMatchObject({
      type: "activity",
      title: "Comprar pão",
      startTime: null,
      recurrence: null,
      links: [],
    });
    await waitFor(() => expect(titulos()).toContain("Comprar pão"));
  });

  it("evento com fim antes do início é barrado", async () => {
    await render(
      <Com>
        <FolhaFormulario visivel tipoInicial="evento" aoFechar={jest.fn()} />
      </Com>,
    );
    await fireEvent.changeText(await screen.findByLabelText("Título"), "Mentoria");
    await fireEvent.changeText(screen.getByLabelText("Início"), "1000");
    await fireEvent.changeText(screen.getByLabelText("Fim"), "0930");
    expect(screen.getByLabelText("Fim").props.value).toBe("09:30");
    await fireEvent.press(screen.getByLabelText("Criar"));
    expect(screen.getByText("O fim precisa ser depois do início")).toBeTruthy();
  });

  it("Repetição: escolher um atalho atualiza o chip; hábitos entram com a própria dificuldade", async () => {
    const criar = jest.spyOn(apiDeDados, "criarItem");
    const fechar = jest.fn();
    await render(
      <Com>
        <FolhaFormulario visivel aoFechar={fechar} />
      </Com>,
    );
    await fireEvent.changeText(await screen.findByLabelText("Título"), "Alongar");
    await fireEvent.press(screen.getByLabelText("Não repete"));
    await fireEvent.press(screen.getByLabelText("Dias úteis"));
    expect(screen.getAllByText("Dias úteis (seg a sex)").length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByLabelText("Pronto"));
    expect(screen.getByLabelText("Dias úteis (seg a sex)")).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("Sem hábito"));
    await fireEvent.press(screen.getByLabelText("Saúde"));
    await fireEvent.press(screen.getByLabelText("Inglês"));
    await fireEvent.press(screen.getByLabelText("Pronto"));
    // a dificuldade padrão é média; trocar a de Saúde (2ª linha, na ordem dos hábitos) para difícil
    await fireEvent.press(screen.getAllByLabelText("Difícil +3")[1]!);

    await fireEvent.press(screen.getByLabelText("Criar"));
    await waitFor(() => expect(fechar).toHaveBeenCalled());
    expect(criar.mock.calls[0]?.[0]).toMatchObject({
      recurrence: { frequency: "weekly", interval: 1, weekdays: [1, 2, 3, 4, 5], end: { type: "never" } },
      links: [
        { habitId: "h-ingles", difficulty: "medium" },
        { habitId: "h-saude", difficulty: "hard" },
      ],
    });
  });
});

describe("Formulário do item: editar ocorrência de série", () => {
  it("Salvar abre o Escopo; Todas vai com a ocorrência e o escopo", async () => {
    const editar = jest.spyOn(apiDeDados, "editarItem");
    const fechar = jest.fn();
    function Editar() {
      const { dados } = useDados();
      const item = dados.itens.find((i) => i.id === "i-duolingo") as Item;
      return <FolhaFormulario visivel item={item} aoFechar={fechar} />;
    }
    await render(
      <Com>
        <Editar />
      </Com>,
    );
    expect((await screen.findByLabelText("Título")).props.value).toBe("Duolingo");
    expect(screen.getByLabelText("Todo dia")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Título"), "Duolingo 15 min");
    await fireEvent.press(screen.getByLabelText("Salvar"));

    expect(screen.getByText("Aplicar a:")).toBeTruthy();
    expect(screen.getByText(/só de hoje em diante/)).toBeTruthy();
    expect(editar).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Todas"));
    await fireEvent.press(screen.getByLabelText("Confirmar"));

    await waitFor(() => expect(fechar).toHaveBeenCalled());
    expect(editar).toHaveBeenCalledWith("i-duolingo", {
      pedido: { title: "Duolingo 15 min", scope: "all", occurrenceDate: expect.any(String) },
      links: [{ habitId: "h-ingles", difficulty: "easy" }],
    });
    await waitFor(() => expect(titulos()).toContain("Duolingo 15 min"));
  });
});
