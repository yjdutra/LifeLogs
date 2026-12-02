import { armazenamentoEmMemoria } from "../armazenamento";
import { criarCliente } from "../cliente";
import { ErroDaApi } from "../erros";

/** Resposta mínima do fetch. */
const resposta = (status: number, corpo?: unknown) =>
  ({
    status,
    ok: status >= 200 && status < 300,
    text: async () => (corpo === undefined ? "" : JSON.stringify(corpo)),
  }) as Response;

const sessao = (n: number) => ({
  accessToken: `access-${n}`,
  refreshToken: `refresh-${n}`,
  user: { id: "u1", email: "yuri@exemplo.com", name: "Yuri", timezone: "America/Sao_Paulo" },
});

type Chamada = { url: string; metodo: string; auth: string | null; corpo: unknown };

/**
 * API falsa: `/auth/refresh` gira os tokens (com um atraso opcional, para várias
 * requisições chegarem durante a mesma renovação); as outras rotas exigem o access token
 * válido do momento.
 */
function apiFalsa(opcoes: { refreshAceita?: boolean; atrasoRefresh?: number } = {}) {
  let versao = 1;
  let tokenValido = "access-1";
  const chamadas: Chamada[] = [];
  const fetch = jest.fn(async (url: string, init: RequestInit) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    const corpo = init.body ? JSON.parse(String(init.body)) : undefined;
    chamadas.push({ url, metodo: String(init.method), auth: headers.authorization ?? null, corpo });
    if (url.endsWith("/auth/refresh")) {
      if (opcoes.atrasoRefresh) await new Promise((r) => setTimeout(r, opcoes.atrasoRefresh));
      if (opcoes.refreshAceita === false) {
        return resposta(401, { error: { code: "invalid_refresh_token", message: "Sessão expirada" } });
      }
      versao += 1;
      tokenValido = `access-${versao}`;
      return resposta(200, sessao(versao));
    }
    if (url.endsWith("/auth/logout")) return resposta(204);
    if (headers.authorization !== `Bearer ${tokenValido}`) {
      return resposta(401, { error: { code: "unauthorized", message: "Token inválido" } });
    }
    return resposta(200, { ok: true, rota: url });
  });
  return {
    fetch,
    chamadas,
    /** O servidor passa a recusar o access token atual (expirou). */
    expirarAccess: () => {
      tokenValido = "outro";
    },
    refreshes: () => chamadas.filter((c) => c.url.endsWith("/auth/refresh")).length,
  };
}

function montar(opcoes: Parameters<typeof apiFalsa>[0] = {}, refreshGuardado: string | null = "refresh-1") {
  const api = apiFalsa(opcoes);
  const armazenamento = armazenamentoEmMemoria(refreshGuardado);
  const cliente = criarCliente({
    baseUrl: "https://api.teste/",
    fetch: api.fetch as unknown as typeof fetch,
    armazenamento,
    tempoLimiteMs: 50,
  });
  return { api, armazenamento, cliente };
}

describe("cliente: renovação da sessão", () => {
  it("sem access token em memória, renova antes da primeira chamada e guarda o refresh novo", async () => {
    const { api, armazenamento, cliente } = montar();
    await expect(cliente.requisitar("/today")).resolves.toEqual({ ok: true, rota: "https://api.teste/today" });
    expect(api.refreshes()).toBe(1);
    expect(armazenamento.valor).toBe("refresh-2");
    expect(api.chamadas.at(-1)?.auth).toBe("Bearer access-2");
  });

  it("várias requisições com 401 ao mesmo tempo disparam UMA renovação; as outras esperam na fila", async () => {
    const { api, cliente } = montar({ atrasoRefresh: 10 });
    await cliente.requisitar("/today"); // entra (1 refresh)
    api.expirarAccess();
    const respostas = await Promise.all([
      cliente.requisitar("/today"),
      cliente.requisitar("/habits"),
      cliente.requisitar("/agenda"),
      cliente.requisitar("/streak"),
    ]);
    expect(respostas.map((r) => (r as { rota: string }).rota)).toEqual([
      "https://api.teste/today",
      "https://api.teste/habits",
      "https://api.teste/agenda",
      "https://api.teste/streak",
    ]);
    expect(api.refreshes()).toBe(2); // a da entrada + uma só para as quatro
    // cada uma foi repetida com o token novo
    const repetidas = api.chamadas.filter((c) => !c.url.includes("/auth/") && c.auth === "Bearer access-3");
    expect(repetidas).toHaveLength(4);
  });

  it("refresh recusado: limpa os tokens, avisa quem ouve e lança erro de sessão", async () => {
    const { armazenamento, cliente } = montar({ refreshAceita: false });
    const perdeu = jest.fn();
    cliente.aoPerderSessao(perdeu);
    const erro = await cliente.requisitar("/today").catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroDaApi);
    expect(erro).toMatchObject({ tipo: "sessao", status: 401, code: "invalid_refresh_token" });
    expect(perdeu).toHaveBeenCalledTimes(1);
    expect(armazenamento.valor).toBeNull();
    expect(cliente.temAccessToken()).toBe(false);
  });

  it("sem refresh guardado, restaurar devolve null sem chamar a API", async () => {
    const { api, cliente } = montar({}, null);
    await expect(cliente.restaurar()).resolves.toBeNull();
    expect(api.fetch).not.toHaveBeenCalled();
  });

  it("restaurar com refresh válido devolve o usuário (sessão longa: entra direto)", async () => {
    const { cliente } = montar();
    await expect(cliente.restaurar()).resolves.toMatchObject({ email: "yuri@exemplo.com" });
    expect(cliente.temAccessToken()).toBe(true);
  });
});

describe("cliente: entrar e sair", () => {
  it("entrar guarda o access em memória e o refresh no armazenamento seguro", async () => {
    const fetch = jest.fn(async () => resposta(200, sessao(7)));
    const armazenamento = armazenamentoEmMemoria();
    const cliente = criarCliente({ baseUrl: "https://api.teste", fetch: fetch as unknown as typeof globalThis.fetch, armazenamento });
    const usuario = await cliente.entrar({ email: "yuri@exemplo.com", password: "segredo-longo" });
    expect(usuario.email).toBe("yuri@exemplo.com");
    expect(armazenamento.valor).toBe("refresh-7");
    expect(cliente.temAccessToken()).toBe(true);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.teste/auth/login");
    expect((init.headers as Record<string, string>).authorization).toBeUndefined();
  });

  it("senha errada vira ErroDaApi http 401 com o code da API", async () => {
    const fetch = jest.fn(async () => resposta(401, { error: { code: "INVALID_CREDENTIALS", message: "x" } }));
    const cliente = criarCliente({ fetch: fetch as unknown as typeof globalThis.fetch, armazenamento: armazenamentoEmMemoria() });
    await expect(cliente.entrar({ email: "a@b.co", password: "errada" })).rejects.toMatchObject({
      tipo: "http",
      status: 401,
      code: "INVALID_CREDENTIALS",
    });
  });

  it("sair limpa memória e armazenamento na hora e avisa a API com o refresh", async () => {
    const { api, armazenamento, cliente } = montar();
    await cliente.requisitar("/today");
    await cliente.sair();
    expect(cliente.temAccessToken()).toBe(false);
    expect(cliente.usuario()).toBeNull();
    expect(armazenamento.valor).toBeNull();
    const logout = api.chamadas.find((c) => c.url.endsWith("/auth/logout"));
    expect(logout?.corpo).toEqual({ refreshToken: "refresh-2" });
    // depois de sair, uma chamada autenticada não tem como renovar
    await expect(cliente.requisitar("/today")).rejects.toMatchObject({ tipo: "sessao" });
  });

  it("sair funciona mesmo sem rede (a API só fica sabendo se der)", async () => {
    const fetch = jest.fn(async () => {
      throw new TypeError("Network request failed");
    });
    const armazenamento = armazenamentoEmMemoria("refresh-9");
    const cliente = criarCliente({ fetch: fetch as unknown as typeof globalThis.fetch, armazenamento });
    await expect(cliente.sair()).resolves.toBeUndefined();
    expect(armazenamento.valor).toBeNull();
  });
});

describe("cliente: erros", () => {
  it("sem conexão vira erro de rede e NÃO derruba a sessão", async () => {
    const fetch = jest.fn(async () => {
      throw new TypeError("Network request failed");
    });
    const armazenamento = armazenamentoEmMemoria("refresh-1");
    const cliente = criarCliente({ fetch: fetch as unknown as typeof globalThis.fetch, armazenamento });
    const perdeu = jest.fn();
    cliente.aoPerderSessao(perdeu);
    const erro = (await cliente.requisitar("/today").catch((e: unknown) => e)) as ErroDaApi;
    expect(erro).toMatchObject({ tipo: "rede", semConexao: true });
    expect(armazenamento.valor).toBe("refresh-1");
    expect(perdeu).not.toHaveBeenCalled();
  });

  it("resposta que passa do tempo limite vira erro de tempo", async () => {
    const fetch = jest.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_, rejeitar) => {
          init.signal?.addEventListener("abort", () => rejeitar(new Error("aborted")));
        }),
    );
    const cliente = criarCliente({
      fetch: fetch as unknown as typeof globalThis.fetch,
      armazenamento: armazenamentoEmMemoria(),
      tempoLimiteMs: 20,
    });
    await expect(cliente.status()).rejects.toMatchObject({ tipo: "tempo", semConexao: true });
  });

  it("erro 422 traz code, message e issues do corpo `{ error }`", async () => {
    const corpo = {
      error: { code: "VALIDATION_ERROR", message: "Dados inválidos", issues: [{ path: "password", message: "curta" }] },
    };
    const fetch = jest.fn(async () => resposta(422, corpo));
    const cliente = criarCliente({ fetch: fetch as unknown as typeof globalThis.fetch, armazenamento: armazenamentoEmMemoria() });
    await expect(
      cliente.cadastrar({ email: "a@b.co", password: "123", timezone: "America/Sao_Paulo" }),
    ).rejects.toMatchObject({ tipo: "http", status: 422, code: "VALIDATION_ERROR", issues: corpo.error.issues });
  });

  it("corpo fora do formato (ex.: proxy 502 em HTML) ainda vira ErroDaApi", async () => {
    const fetch = jest.fn(async () => ({ status: 502, ok: false, text: async () => "<html>Bad gateway</html>" }) as Response);
    const cliente = criarCliente({ fetch: fetch as unknown as typeof globalThis.fetch, armazenamento: armazenamentoEmMemoria() });
    await expect(cliente.status()).rejects.toMatchObject({ tipo: "http", status: 502, code: "http_502" });
  });

  it("refresh com a API fora do ar (5xx) não derruba a sessão", async () => {
    const fetch = jest.fn(async () => resposta(503, { error: { code: "unavailable", message: "fora" } }));
    const armazenamento = armazenamentoEmMemoria("refresh-1");
    const cliente = criarCliente({ fetch: fetch as unknown as typeof globalThis.fetch, armazenamento });
    await expect(cliente.restaurar()).rejects.toMatchObject({ tipo: "http", status: 503 });
    expect(armazenamento.valor).toBe("refresh-1");
  });
});
