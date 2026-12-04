import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { criarQueryClient } from "@/api/consultas";
import { ContextoApiDeDados } from "@/api/dados";
import { apiLocal as apiDeDados, redefinirLocal } from "@/api/local";
import { DadosProvider } from "@/estado/DadosProvider";
import { FolhaFormulario } from "@/folhas/FormularioItem";
import { notificacoesNativas } from "@/notificacoes/modulo";
import { TemaProvider } from "@/tema/TemaProvider";

/** "Avisar" no formulário do item (§3.10) e o pedido de permissão na 1ª vez (§6.2). */
jest.mock("expo-router", () => ({ router: { back: jest.fn(), replace: jest.fn(), canGoBack: () => false } }));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("@/ui/Feedback", () => ({ useFeedback: () => ({ snackbar: jest.fn(), toast: jest.fn(), celebrar: jest.fn() }) }));
jest.mock("@/lib/haptico", () => ({ haptico: { leve: jest.fn(), sucesso: jest.fn(), erro: jest.fn() } }));
jest.mock("@/notificacoes/modulo", () => ({ notificacoesNativas: jest.fn(), logDev: jest.fn() }));
const mockRequisitar = jest.fn(async () => ({}));
jest.mock("@/api/cliente", () => ({ cliente: { requisitar: (...a: unknown[]) => mockRequisitar(...(a as [])) } }));

const nativas = notificacoesNativas as jest.Mock;
let permissao = { granted: false, canAskAgain: true };
const modulo = {
  getPermissionsAsync: jest.fn(async () => permissao),
  requestPermissionsAsync: jest.fn(async () => {
    permissao = { granted: true, canAskAgain: true };
    return permissao;
  }),
  getDevicePushTokenAsync: jest.fn(async () => ({ type: "android", data: "fcm-token-de-teste-0123456789" })),
};

let consultas = criarQueryClient();
const Com = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={consultas}>
    <ContextoApiDeDados.Provider value={apiDeDados}>
      <TemaProvider>
        <DadosProvider>{children}</DadosProvider>
      </TemaProvider>
    </ContextoApiDeDados.Provider>
  </QueryClientProvider>
);

beforeEach(async () => {
  redefinirLocal();
  consultas = criarQueryClient();
  jest.clearAllMocks();
  await AsyncStorage.clear();
  permissao = { granted: true, canAskAgain: true };
  nativas.mockReturnValue(modulo);
});
afterEach(() => {
  consultas.clear();
  jest.restoreAllMocks();
});

async function abrirEvento() {
  await render(
    <Com>
      <FolhaFormulario visivel tipoInicial="evento" aoFechar={jest.fn()} />
    </Com>,
  );
  await fireEvent.changeText(await screen.findByLabelText("Título"), "Aula de inglês");
}

describe("Avisar", () => {
  it("só aparece com hora: atividade sem hora não tem; ao pôr a hora, aparece", async () => {
    await render(
      <Com>
        <FolhaFormulario visivel aoFechar={jest.fn()} />
      </Com>,
    );
    await screen.findByLabelText("Título");
    expect(screen.queryByLabelText("Avisar")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Adicionar hora"));
    await fireEvent.changeText(screen.getByLabelText("Hora"), "0800");
    expect(screen.getByLabelText("Avisar")).toBeTruthy();
  });

  it("ligar começa em 10 min; a antecedência escolhida vai no reminderMinutesBefore", async () => {
    const criar = jest.spyOn(apiDeDados, "criarItem");
    await abrirEvento();
    expect(screen.getByLabelText("Avisar").props.value).toBe(false);
    expect(screen.queryByLabelText("Avisar 10 min antes")).toBeNull();

    await fireEvent(screen.getByLabelText("Avisar"), "valueChange", true);
    expect(screen.getByLabelText("Avisar 10 min antes").props.accessibilityState).toMatchObject({ selected: true });
    for (const r of ["Avisar na hora", "Avisar 5 min antes", "Avisar 15 min antes", "Avisar 30 min antes", "Avisar 60 min antes"]) {
      expect(screen.getByLabelText(r)).toBeTruthy();
    }
    await fireEvent.press(screen.getByLabelText("Avisar na hora"));
    await fireEvent.press(screen.getByLabelText("Criar"));
    await waitFor(() => expect(criar).toHaveBeenCalled());
    await waitFor(() => expect(consultas.isFetching()).toBe(0)); // o Hoje recarrega depois de criar
    expect(criar.mock.calls[0]?.[0]).toMatchObject({ type: "event", reminderMinutesBefore: 0 });
  });

  it("desligado (ou dia inteiro) vai null", async () => {
    const criar = jest.spyOn(apiDeDados, "criarItem");
    await abrirEvento();
    await fireEvent(screen.getByLabelText("Avisar"), "valueChange", true);
    await fireEvent(screen.getByLabelText("Dia inteiro"), "valueChange", true);
    expect(screen.queryByLabelText("Avisar")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Criar"));
    await waitFor(() => expect(criar).toHaveBeenCalled());
    await waitFor(() => expect(consultas.isFetching()).toBe(0)); // o Hoje recarrega depois de criar
    expect(criar.mock.calls[0]?.[0]).toMatchObject({ startTime: null, reminderMinutesBefore: null });
  });

  it("1ª vez sem permissão: folha explicativa; Ativar pede a permissão e registra o aparelho", async () => {
    permissao = { granted: false, canAskAgain: true };
    await abrirEvento();
    await fireEvent(screen.getByLabelText("Avisar"), "valueChange", true);
    expect(await screen.findByText("Quer aviso dos seus eventos e atividades?")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Ativar"));
    await waitFor(() => expect(modulo.requestPermissionsAsync).toHaveBeenCalled());
    await waitFor(() =>
      expect(mockRequisitar).toHaveBeenCalledWith("/devices", expect.objectContaining({ metodo: "POST" })),
    );
  });

  it("depois do 'Agora não', não pergunta de novo: só o aviso discreto com Permitir", async () => {
    permissao = { granted: false, canAskAgain: true };
    await abrirEvento();
    await fireEvent(screen.getByLabelText("Avisar"), "valueChange", true);
    await fireEvent.press(await screen.findByLabelText("Agora não"));
    expect(modulo.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(screen.getByText("As notificações estão desligadas neste aparelho.")).toBeTruthy();

    await fireEvent(screen.getByLabelText("Avisar"), "valueChange", false);
    await fireEvent(screen.getByLabelText("Avisar"), "valueChange", true);
    await waitFor(() => expect(screen.getByLabelText("Avisar 10 min antes")).toBeTruthy());
    expect(screen.queryByText("Quer aviso dos seus eventos e atividades?")).toBeNull();
  });

  it("permissão já concedida: nenhuma folha nem aviso", async () => {
    await abrirEvento();
    await fireEvent(screen.getByLabelText("Avisar"), "valueChange", true);
    await waitFor(() => expect(modulo.getPermissionsAsync).toHaveBeenCalled());
    expect(screen.queryByText("Quer aviso dos seus eventos e atividades?")).toBeNull();
    expect(screen.queryByText("As notificações estão desligadas neste aparelho.")).toBeNull();
  });
});
