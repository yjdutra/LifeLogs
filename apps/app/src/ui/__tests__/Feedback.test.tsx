import { fireEvent, render, screen } from "@testing-library/react-native";
import { Pressable, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { TemaProvider } from "@/tema/TemaProvider";

import { FeedbackProvider, useFeedback } from "../Feedback";

const METRICAS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

/** Concluir um item com dois hábitos que batem a meta no mesmo toque. */
function Disparo() {
  const fb = useFeedback();
  return (
    <Pressable
      onPress={() => {
        fb.celebrar({ titulo: "Meta batida em Inglês!", texto: "Semana: 3 de 7", mascote: { forma: "polvo", cor: "azul" } });
        fb.celebrar({ titulo: "Meta batida em Saúde!", texto: "Semana: 1 de 7", mascote: { forma: "gota", cor: "verde" } });
      }}
    >
      <Text>disparar</Text>
    </Pressable>
  );
}

async function montarEDisparar() {
  await render(
    <SafeAreaProvider initialMetrics={METRICAS}>
      <TemaProvider>
        <FeedbackProvider>
          <Disparo />
        </FeedbackProvider>
      </TemaProvider>
    </SafeAreaProvider>,
  );
  await fireEvent.press(screen.getByText("disparar"));
}

describe("CelebracaoMeta", () => {
  it("duas metas no mesmo toque: a primeira aparece e a segunda vem na fila", async () => {
    await montarEDisparar();
    expect(screen.getByText("Meta batida em Inglês!")).toBeTruthy();
    expect(screen.queryByText("Meta batida em Saúde!")).toBeNull();
    // o toque fecha a primeira e traz a próxima
    await fireEvent.press(screen.getByRole("alert"));
    expect(screen.getByText("Meta batida em Saúde!")).toBeTruthy();
    expect(screen.queryByText("Meta batida em Inglês!")).toBeNull();
  });
});

function Snack() {
  const fb = useFeedback();
  return (
    <Pressable
      onPress={() =>
        fb.snackbar(
          "+2 em Saúde",
          { texto: "Desfazer", aoTocar: mockDesfazer },
          { texto: "Adicionar descrição", aoTocar: mockDescrever },
        )
      }
    >
      <Text>snack</Text>
    </Pressable>
  );
}
const mockDesfazer = jest.fn();
const mockDescrever = jest.fn();

describe("Snackbar", () => {
  it("avulso: 'Adicionar descrição' e 'Desfazer', cada um com alvo de 48 dp", async () => {
    await render(
      <SafeAreaProvider initialMetrics={METRICAS}>
        <TemaProvider>
          <FeedbackProvider>
            <Snack />
          </FeedbackProvider>
        </TemaProvider>
      </SafeAreaProvider>,
    );
    await fireEvent.press(screen.getByText("snack"));
    for (const nome of ["Adicionar descrição", "Desfazer"]) {
      const botao = screen.getByRole("button", { name: nome });
      const estilo = typeof botao.props.style === "function" ? botao.props.style({ pressed: false }) : botao.props.style;
      expect(estilo).toMatchObject({ minHeight: 48, minWidth: 48 });
    }
    await fireEvent.press(screen.getByRole("button", { name: "Adicionar descrição" }));
    expect(mockDescrever).toHaveBeenCalledTimes(1);
    expect(mockDesfazer).not.toHaveBeenCalled();
    expect(screen.queryByText("+2 em Saúde")).toBeNull();
  });
});
