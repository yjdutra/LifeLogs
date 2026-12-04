import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { notificacoesNativas } from "@/notificacoes/modulo";
import { TemaProvider } from "@/tema/TemaProvider";

import { AjustesNotificacoes } from "../AjustesNotificacoes";

/** Ajustes › Notificações (§6.3, só o que existe): status da permissão e o push de teste. */
jest.mock("expo-router", () => ({ router: { back: jest.fn(), replace: jest.fn(), canGoBack: () => false } }));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
const mockToast = jest.fn();
jest.mock("@/ui/Feedback", () => ({ useFeedback: () => ({ snackbar: jest.fn(), toast: mockToast, celebrar: jest.fn() }) }));
jest.mock("@/lib/haptico", () => ({ haptico: { leve: jest.fn(), sucesso: jest.fn(), erro: jest.fn() } }));
jest.mock("@/notificacoes/modulo", () => ({ notificacoesNativas: jest.fn(), logDev: jest.fn() }));
const mockRequisitar = jest.fn();
jest.mock("@/api/cliente", () => ({ cliente: { requisitar: (...a: unknown[]) => mockRequisitar(...a) } }));

const nativas = notificacoesNativas as jest.Mock;
const modulo = (granted: boolean, canAskAgain = !granted) => ({
  getPermissionsAsync: jest.fn(async () => ({ granted, canAskAgain })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  getDevicePushTokenAsync: jest.fn(async () => ({ type: "android", data: "fcm-token-de-teste-0123456789" })),
});

const abrir = () =>
  render(
    <TemaProvider>
      <AjustesNotificacoes />
    </TemaProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockRequisitar.mockResolvedValue({ devices: 1, sent: 1, deactivated: 0, failed: 0 });
});

describe("Ajustes › Notificações", () => {
  it("concedida: interruptor ligado (só leitura) e o teste chama POST /devices/test", async () => {
    nativas.mockReturnValue(modulo(true));
    await abrir();
    expect(await screen.findByText("Ligadas neste aparelho")).toBeTruthy();
    const geral = screen.getByLabelText("Notificações");
    expect(geral.props.value).toBe(true);
    expect(geral.props.disabled).toBe(true);

    await fireEvent.press(screen.getByLabelText("Enviar notificação de teste"));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Notificação de teste enviada"));
    expect(mockRequisitar).toHaveBeenCalledWith("/devices", expect.objectContaining({ metodo: "POST" }));
    expect(mockRequisitar).toHaveBeenCalledWith("/devices/test", { metodo: "POST", corpo: {} });
  });

  it("erro da API no teste (ex.: 422 sem aparelho ativo): mostra a mensagem", async () => {
    nativas.mockReturnValue(modulo(true));
    const { ErroDaApi } = jest.requireActual("@/api/erros");
    mockRequisitar.mockImplementation(async (caminho: string) => {
      if (caminho === "/devices/test") {
        throw new ErroDaApi("http", { status: 422, code: "RULE_VIOLATION", message: "Nenhum aparelho ativo" });
      }
      return {};
    });
    await abrir();
    await fireEvent.press(await screen.findByLabelText("Enviar notificação de teste"));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Nenhum aparelho ativo"));
  });

  it("negada: mostra 'Abrir ajustes do Android' e o teste fica desabilitado", async () => {
    nativas.mockReturnValue(modulo(false, false));
    await abrir();
    expect(await screen.findByText("Bloqueadas nos ajustes do Android")).toBeTruthy();
    expect(screen.getByLabelText("Abrir ajustes do Android")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Enviar notificação de teste"));
    expect(mockRequisitar).not.toHaveBeenCalled();
  });

  it("Expo Go / web: avisa que só funciona no app instalado", async () => {
    nativas.mockReturnValue(null);
    await abrir();
    expect(await screen.findByText("Só no app instalado (não no Expo Go nem no navegador)")).toBeTruthy();
  });
});
