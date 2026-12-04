import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook } from "@testing-library/react-native";
import { Text } from "react-native";

import { criarQueryClient } from "@/api/consultas";
import { SessaoProvider, useSessao } from "@/estado/SessaoProvider";

import { esquecerToquesTratados, useNotificacoesDaSessao } from "../ganchos";
import { notificacoesNativas } from "../modulo";
import { esquecerAparelho, registrarAparelho, rotaDaResposta, rotaDoLink } from "../push";

/**
 * Push dos lembretes: registro do token FCM na conta, logout, e o link do toque. O módulo
 * nativo (`expo-notifications`) é um falso; a API, um `requisitar` espião.
 */
jest.mock("../modulo", () => ({ notificacoesNativas: jest.fn(), logDev: jest.fn() }));
const mockRequisitar = jest.fn();
jest.mock("@/api/cliente", () => ({ cliente: { requisitar: (...a: unknown[]) => mockRequisitar(...a) } }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/widget/atualizar", () => ({ esquecerNoWidget: jest.fn() }));

const TOKEN = "fcm-token-de-teste-0123456789";
const nativas = notificacoesNativas as jest.Mock;

type Ouvinte = (r: unknown) => void;
let ouvinteDeToque: Ouvinte | null = null;

function moduloFalso(o: Record<string, unknown> = {}) {
  return {
    getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    getDevicePushTokenAsync: jest.fn(async () => ({ type: "android", data: TOKEN })),
    getLastNotificationResponseAsync: jest.fn(async () => null),
    clearLastNotificationResponseAsync: jest.fn(async () => undefined),
    addNotificationResponseReceivedListener: jest.fn((f: Ouvinte) => {
      ouvinteDeToque = f;
      return { remove: jest.fn() };
    }),
    addPushTokenListener: jest.fn(() => ({ remove: jest.fn() })),
    ...o,
  };
}

/** Uma resposta de toque como o expo-notifications entrega uma mensagem FCM direta. */
const toque = (data: Record<string, string>, id = "msg-1") => ({
  actionIdentifier: "expo.modules.notifications.actions.DEFAULT",
  notification: { date: 1, request: { identifier: id, content: { title: "Aula", body: "Começa em 10 min", data }, trigger: { type: "push" } } },
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockRequisitar.mockResolvedValue({});
  nativas.mockReturnValue(moduloFalso());
  ouvinteDeToque = null;
  esquecerToquesTratados();
  await AsyncStorage.clear();
});

describe("registro do token (POST /devices)", () => {
  it("com permissão: manda o token FCM nativo da conta e o guarda para o logout", async () => {
    await expect(registrarAparelho()).resolves.toBe(TOKEN);
    expect(mockRequisitar).toHaveBeenCalledWith("/devices", {
      metodo: "POST",
      corpo: { token: TOKEN, platform: "android" },
    });
    expect(await AsyncStorage.getItem("lifelogs.pushToken")).toBe(TOKEN);
  });

  it("sem permissão: não pede token nem chama a API", async () => {
    const m = moduloFalso({ getPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true })) });
    nativas.mockReturnValue(m);
    await expect(registrarAparelho()).resolves.toBeNull();
    expect(m.getDevicePushTokenAsync).not.toHaveBeenCalled();
    expect(mockRequisitar).not.toHaveBeenCalled();
  });

  it("Expo Go / web (sem módulo): falha em silêncio", async () => {
    nativas.mockReturnValue(null);
    await expect(registrarAparelho()).resolves.toBeNull();
    expect(mockRequisitar).not.toHaveBeenCalled();
  });

  it("sem google-services.json (o FCM lança): falha em silêncio", async () => {
    const semFirebase = jest.fn(async () => {
      throw new Error("Default FirebaseApp is not initialized in this process");
    });
    nativas.mockReturnValue(moduloFalso({ getDevicePushTokenAsync: semFirebase }));
    await expect(registrarAparelho()).resolves.toBeNull();
    expect(mockRequisitar).not.toHaveBeenCalled();
  });

  it("API fora do ar: falha em silêncio e não guarda o token", async () => {
    mockRequisitar.mockRejectedValue(new Error("rede"));
    await expect(registrarAparelho()).resolves.toBeNull();
    expect(await AsyncStorage.getItem("lifelogs.pushToken")).toBeNull();
  });
});

describe("logout (DELETE /devices/:token)", () => {
  it("tira o aparelho registrado e esquece o token", async () => {
    await AsyncStorage.setItem("lifelogs.pushToken", TOKEN);
    await esquecerAparelho();
    expect(mockRequisitar).toHaveBeenCalledWith(`/devices/${TOKEN}`, { metodo: "DELETE" });
    expect(await AsyncStorage.getItem("lifelogs.pushToken")).toBeNull();
  });

  it("sem token registrado não chama a API", async () => {
    await esquecerAparelho();
    expect(mockRequisitar).not.toHaveBeenCalled();
  });

  it("API fora ou lenta: não falha nem segura a saída além do limite", async () => {
    await AsyncStorage.setItem("lifelogs.pushToken", TOKEN);
    mockRequisitar.mockRejectedValueOnce(new Error("rede"));
    await expect(esquecerAparelho()).resolves.toBeUndefined();

    await AsyncStorage.setItem("lifelogs.pushToken", TOKEN);
    mockRequisitar.mockReturnValueOnce(new Promise(() => undefined)); // nunca responde
    await expect(esquecerAparelho(undefined, 20)).resolves.toBeUndefined();
  });

  it("Sair: o DELETE do aparelho sai ANTES de esquecer a sessão (precisa do access token)", async () => {
    await AsyncStorage.setItem("lifelogs.pushToken", TOKEN);
    const ordem: string[] = [];
    const cliente = {
      restaurar: jest.fn(async () => ({ id: "u", email: "a@b.c", timezone: "America/Sao_Paulo" })),
      status: jest.fn(),
      aoPerderSessao: () => () => undefined,
      requisitar: jest.fn(async (caminho: string, op: { metodo: string }) => void ordem.push(`${op.metodo} ${caminho}`)),
      sair: jest.fn(async () => void ordem.push("sair")),
    };
    let sair: () => Promise<void> = async () => undefined;
    function Pega() {
      sair = useSessao().sair;
      return <Text>ok</Text>;
    }
    const consultas = criarQueryClient();
    await render(
      <QueryClientProvider client={consultas}>
        {/* @ts-expect-error cliente parcial, só o que a sessão usa aqui */}
        <SessaoProvider cliente={cliente}>
          <Pega />
        </SessaoProvider>
      </QueryClientProvider>,
    );
    await act(() => sair());
    expect(ordem).toEqual([`DELETE /devices/${TOKEN}`, "sair"]);
    consultas.clear();
  });
});

describe("link do toque", () => {
  it("lifelogs://item/{id}?data= vira a rota do item", () => {
    expect(rotaDoLink("lifelogs://item/abc-123?data=2026-12-04")).toBe("/item/abc-123?data=2026-12-04");
    expect(rotaDoLink("lifelogs://hoje")).toBe("/hoje");
  });

  it("outro esquema, caminho estranho ou nada: ignora", () => {
    for (const url of ["https://x.com/item/1", "lifelogs://../segredo", "lifelogs://item/1?data=<script>", 42, undefined, ""]) {
      expect(rotaDoLink(url)).toBeNull();
    }
  });

  it("acha o link no data do FCM (content.data) ou, na falta, no remoteMessage", () => {
    expect(rotaDaResposta(toque({ kind: "reminder", url: "lifelogs://item/i1?data=2026-12-04" }))).toBe(
      "/item/i1?data=2026-12-04",
    );
    const reserva = {
      notification: { request: { content: { data: null }, trigger: { remoteMessage: { data: { url: "lifelogs://item/i2?data=2026-12-05" } } } } },
    };
    expect(rotaDaResposta(reserva)).toBe("/item/i2?data=2026-12-05");
    expect(rotaDaResposta(toque({ kind: "test" }))).toBeNull();
  });

  it("ocorrência movida: leva também o dia onde ela cai", () => {
    const r = toque({ kind: "reminder", url: "lifelogs://item/i1?data=2026-12-04", originalDate: "2026-12-04", date: "2026-12-06" });
    expect(rotaDaResposta(r)).toBe("/item/i1?data=2026-12-04&dia=2026-12-06");
    const naoMovida = toque({ kind: "reminder", url: "lifelogs://item/i1?data=2026-12-04", originalDate: "2026-12-04", date: "2026-12-04" });
    expect(rotaDaResposta(naoMovida)).toBe("/item/i1?data=2026-12-04");
  });
});

describe("sessão: registro na abertura e toque na notificação", () => {
  it("registra o aparelho ao montar (depois do login / abertura com sessão)", async () => {
    await renderHook(() => useNotificacoesDaSessao(jest.fn()));
    await act(async () => undefined);
    expect(mockRequisitar).toHaveBeenCalledWith("/devices", expect.objectContaining({ metodo: "POST" }));
  });

  it("app fechado: o toque que abriu o app leva ao item, uma vez só, e é limpo", async () => {
    const r = toque({ kind: "reminder", url: "lifelogs://item/i1?data=2026-12-04" });
    const m = moduloFalso({ getLastNotificationResponseAsync: jest.fn(async () => r) });
    nativas.mockReturnValue(m);
    const navegar = jest.fn();
    await renderHook(() => useNotificacoesDaSessao(navegar));
    await act(async () => undefined);
    expect(navegar).toHaveBeenCalledWith("/item/i1?data=2026-12-04");
    expect(m.clearLastNotificationResponseAsync).toHaveBeenCalled();
    // o mesmo toque chegando também pelo ouvinte não abre de novo
    await act(async () => ouvinteDeToque?.(r));
    expect(navegar).toHaveBeenCalledTimes(1);
  });

  it("app aberto: cada toque novo leva ao item dele", async () => {
    const navegar = jest.fn();
    await renderHook(() => useNotificacoesDaSessao(navegar));
    await act(async () => undefined);
    expect(navegar).not.toHaveBeenCalled();
    await act(async () => ouvinteDeToque?.(toque({ kind: "reminder", url: "lifelogs://item/i9?data=2026-12-04" }, "msg-9")));
    expect(navegar).toHaveBeenCalledWith("/item/i9?data=2026-12-04");
    await act(async () => ouvinteDeToque?.(toque({ kind: "test" }, "msg-10")));
    expect(navegar).toHaveBeenCalledTimes(1);
  });

  it("sem módulo (Expo Go / web): nada quebra e nada navega", async () => {
    nativas.mockReturnValue(null);
    const navegar = jest.fn();
    await renderHook(() => useNotificacoesDaSessao(navegar));
    await act(async () => undefined);
    expect(navegar).not.toHaveBeenCalled();
    expect(mockRequisitar).not.toHaveBeenCalled();
  });
});
