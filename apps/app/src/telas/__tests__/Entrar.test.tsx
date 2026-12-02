import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import type { ClienteDaApi } from "@/api/cliente";
import { criarQueryClient } from "@/api/consultas";
import { ErroDaApi } from "@/api/erros";
import { SessaoProvider, useSessao } from "@/estado/SessaoProvider";
import { definirFusoDaConta } from "@/lib/relogio";
import { TemaProvider } from "@/tema/TemaProvider";
import { Texto } from "@/ui/Texto";

import { TelaEntrar } from "../TelaEntrar";

/** Login e "Criar sua conta" (§3.1) com um cliente da API falso. */
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);

const usuario = { id: "u1", email: "yuri@exemplo.com", name: null, timezone: "America/Sao_Paulo" };

function clienteFalso(parcial: Partial<Record<keyof ClienteDaApi, unknown>> = {}) {
  return {
    status: jest.fn(async () => ({ needsSignup: false })),
    restaurar: jest.fn(async () => null),
    entrar: jest.fn(async () => usuario),
    cadastrar: jest.fn(async () => usuario),
    sair: jest.fn(async () => undefined),
    aoPerderSessao: jest.fn(() => () => undefined),
    ...parcial,
  } as unknown as ClienteDaApi & Record<string, jest.Mock>;
}

/** Mostra a fase da sessão, para saber se entrou. */
function Fase() {
  const { estado } = useSessao();
  return <Texto testID="fase">{estado.fase}</Texto>;
}

async function montar(cliente: ClienteDaApi) {
  await render(
    <QueryClientProvider client={criarQueryClient()}>
      <TemaProvider>
        <SessaoProvider cliente={cliente}>
          <TelaEntrar />
          <Fase />
        </SessaoProvider>
      </TemaProvider>
    </QueryClientProvider>,
  );
}

const fase = () => screen.getByTestId("fase").props.children as string;

afterEach(() => definirFusoDaConta(null));

describe("abertura", () => {
  it("com refresh válido entra direto, sem mostrar o Login", async () => {
    const c = clienteFalso({ restaurar: jest.fn(async () => usuario) });
    await montar(c);
    await waitFor(() => expect(fase()).toBe("dentro"));
    expect(c.status).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Entrar")).toBeNull();
  });

  it("com refresh guardado mas sem conexão, entra também (o refresh continua guardado)", async () => {
    const c = clienteFalso({ restaurar: jest.fn(async () => Promise.reject(new ErroDaApi("rede"))) });
    await montar(c);
    await waitFor(() => expect(fase()).toBe("dentro"));
  });

  it("API sem usuário: mostra Criar sua conta", async () => {
    await montar(clienteFalso({ status: jest.fn(async () => ({ needsSignup: true })) }));
    expect(await screen.findByText("Criar sua conta")).toBeTruthy();
    expect(screen.getByLabelText("Confirmar senha")).toBeTruthy();
  });

  it("sem conexão: avisa e desabilita Entrar; Tentar de novo pergunta de novo", async () => {
    const status = jest
      .fn()
      .mockRejectedValueOnce(new ErroDaApi("rede"))
      .mockResolvedValueOnce({ needsSignup: false });
    await montar(clienteFalso({ status }));
    expect(await screen.findByText("Sem conexão. Conecte-se para entrar.")).toBeTruthy();
    expect(screen.getByLabelText("Entrar").props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByLabelText("Tentar de novo"));
    await waitFor(() => expect(screen.queryByText("Sem conexão. Conecte-se para entrar.")).toBeNull());
    expect(screen.getByLabelText("Entrar").props.accessibilityState).toMatchObject({ disabled: false });
  });
});

describe("Login", () => {
  it("valida antes de chamar a API", async () => {
    const c = clienteFalso();
    await montar(c);
    await fireEvent.press(await screen.findByLabelText("Entrar"));
    expect(screen.getByText("Informe o e-mail")).toBeTruthy();
    expect(screen.getByText("Informe a senha")).toBeTruthy();
    expect(c.entrar).not.toHaveBeenCalled();
  });

  it("senha errada: texto inline sob a senha", async () => {
    const c = clienteFalso({
      entrar: jest.fn(async () => Promise.reject(new ErroDaApi("http", { status: 401, code: "invalid_credentials" }))),
    });
    await montar(c);
    await fireEvent.changeText(await screen.findByLabelText("E-mail"), "yuri@exemplo.com");
    await fireEvent.changeText(screen.getByLabelText("Senha"), "errada-123");
    await fireEvent.press(screen.getByLabelText("Entrar"));
    expect(await screen.findByText("E-mail ou senha incorretos")).toBeTruthy();
    expect(fase()).toBe("fora");
  });

  it("certo: entra (vai para Hoje) com o e-mail sem espaços", async () => {
    const c = clienteFalso();
    await montar(c);
    await fireEvent.changeText(await screen.findByLabelText("E-mail"), "  yuri@exemplo.com ");
    await fireEvent.changeText(screen.getByLabelText("Senha"), "uma-senha-longa");
    await fireEvent.press(screen.getByLabelText("Entrar"));
    await waitFor(() => expect(fase()).toBe("dentro"));
    expect(c.entrar).toHaveBeenCalledWith(
      expect.objectContaining({ email: "yuri@exemplo.com", password: "uma-senha-longa" }),
    );
  });

  it("o olho mostra e oculta a senha", async () => {
    await montar(clienteFalso());
    const senha = await screen.findByLabelText("Senha");
    expect(senha.props.secureTextEntry).toBe(true);
    await fireEvent.press(screen.getByLabelText("Mostrar senha"));
    expect(screen.getByLabelText("Senha").props.secureTextEntry).toBe(false);
  });
});

describe("Criar sua conta", () => {
  const preencher = async (senha: string, confirmacao: string) => {
    await fireEvent.changeText(await screen.findByLabelText("E-mail"), "yuri@exemplo.com");
    await fireEvent.changeText(screen.getByLabelText("Senha"), senha);
    await fireEvent.changeText(screen.getByLabelText("Confirmar senha"), confirmacao);
    await fireEvent.press(screen.getByLabelText("Criar conta"));
  };

  it("senha com menos de 10 caracteres e confirmação diferente são barradas", async () => {
    const c = clienteFalso({ status: jest.fn(async () => ({ needsSignup: true })) });
    await montar(c);
    await preencher("curta", "curta");
    expect(screen.getByText("Use pelo menos 10 caracteres")).toBeTruthy();
    await preencher("0123456789", "0123456780");
    expect(screen.getByText("As senhas não são iguais")).toBeTruthy();
    expect(c.cadastrar).not.toHaveBeenCalled();
  });

  it("cria a conta com o fuso detectado e entra; nome vazio não vai", async () => {
    const c = clienteFalso({ status: jest.fn(async () => ({ needsSignup: true })) });
    await montar(c);
    await preencher("0123456789", "0123456789");
    await waitFor(() => expect(fase()).toBe("dentro"));
    expect(c.cadastrar).toHaveBeenCalledWith(
      expect.objectContaining({
        name: undefined,
        email: "yuri@exemplo.com",
        password: "0123456789",
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    );
  });

  it("problemas por campo da API (VALIDATION_ERROR) aparecem sob o campo", async () => {
    const c = clienteFalso({
      status: jest.fn(async () => ({ needsSignup: true })),
      cadastrar: jest.fn(async () =>
        Promise.reject(
          new ErroDaApi("http", {
            status: 422,
            code: "VALIDATION_ERROR",
            issues: [{ path: "email", message: "E-mail inválido para a API" }],
          }),
        ),
      ),
    });
    await montar(c);
    await preencher("0123456789", "0123456789");
    expect(await screen.findByText("E-mail inválido para a API")).toBeTruthy();
  });

  it("se a conta já existir (403), volta a perguntar e mostra o Login", async () => {
    const status = jest
      .fn()
      .mockResolvedValueOnce({ needsSignup: true })
      .mockResolvedValueOnce({ needsSignup: false });
    const c = clienteFalso({
      status,
      cadastrar: jest.fn(async () => Promise.reject(new ErroDaApi("http", { status: 403, code: "signup_closed" }))),
    });
    await montar(c);
    await preencher("0123456789", "0123456789");
    expect(await screen.findByLabelText("Entrar")).toBeTruthy();
    expect(screen.queryByText("Criar sua conta")).toBeNull();
  });
});
