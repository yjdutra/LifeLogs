import { afterEach, describe, expect, it, vi } from "vitest";

/** `lib/env.ts` valida na importação; cada caso reimporta o módulo com outro ambiente. */
async function carregarEnv() {
  vi.resetModules();
  return (await import("../src/lib/env.js")).env;
}

/** Chave de 40 caracteres, só para teste. */
const TOKEN = "t".repeat(40);
/** Segredo dos access tokens, só para teste. */
const SEGREDO = "s".repeat(40);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("env", () => {
  it("sem DATABASE_URL, falha na subida com mensagem clara", async () => {
    vi.stubEnv("DATABASE_URL", "");

    await expect(carregarEnv()).rejects.toThrow(/DATABASE_URL é obrigatória/);
  });

  it("PORT inválida falha em vez de subir numa porta errada", async () => {
    vi.stubEnv("PORT", "abc");

    await expect(carregarEnv()).rejects.toThrow(/PORT/);
  });

  it("NODE_ENV fora da lista falha", async () => {
    vi.stubEnv("NODE_ENV", "staging");

    await expect(carregarEnv()).rejects.toThrow(/NODE_ENV/);
  });

  it("sem HOST, escuta só em 127.0.0.1 (em produção, HOST=0.0.0.0 é explícito)", async () => {
    vi.stubEnv("HOST", undefined);

    expect((await carregarEnv()).HOST).toBe("127.0.0.1");
  });

  it("converte PORT para número e deriva isProd/isTest", async () => {
    vi.stubEnv("PORT", "4000");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", SEGREDO);
    vi.stubEnv("MCP_TOKEN", TOKEN);
    vi.stubEnv("MCP_ALLOWED_HOSTS", "api.exemplo.app");
    vi.stubEnv("SIGNUP_EMAIL", "dono@exemplo.com");

    const env = await carregarEnv();
    expect(env.PORT).toBe(4000);
    expect(env.isProd).toBe(true);
    expect(env.isTest).toBe(false);
  });
});

describe("env: chave e hosts do /mcp", () => {
  it("fora de produção, os dois são opcionais", async () => {
    vi.stubEnv("MCP_TOKEN", undefined);
    vi.stubEnv("MCP_ALLOWED_HOSTS", undefined);

    const env = await carregarEnv();
    expect(env.MCP_TOKEN).toBeUndefined();
    expect(env.MCP_ALLOWED_HOSTS).toBeUndefined();
  });

  it("separa MCP_ALLOWED_HOSTS por vírgula, sem espaços e em minúsculas", async () => {
    vi.stubEnv("MCP_ALLOWED_HOSTS", " API.exemplo.app , localhost,,[::1] ");

    expect((await carregarEnv()).MCP_ALLOWED_HOSTS).toEqual(["api.exemplo.app", "localhost", "[::1]"]);
  });

  it.each(["https://api.exemplo.app", "api.exemplo.app:443", "api.exemplo.app/mcp", " , "])(
    "MCP_ALLOWED_HOSTS %j (não é lista de hostnames) falha",
    async (valor) => {
      vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", SEGREDO);
      vi.stubEnv("MCP_TOKEN", TOKEN);
      vi.stubEnv("MCP_ALLOWED_HOSTS", valor);

      await expect(carregarEnv()).rejects.toThrow(/MCP_ALLOWED_HOSTS/);
    },
  );

  describe("em produção", () => {
    it("sobe com chave longa e hosts", async () => {
      vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", SEGREDO);
      vi.stubEnv("MCP_TOKEN", TOKEN);
      vi.stubEnv("MCP_ALLOWED_HOSTS", "api.exemplo.app");
      vi.stubEnv("SIGNUP_EMAIL", "dono@exemplo.com");

      const env = await carregarEnv();
      expect(env.MCP_TOKEN).toBe(TOKEN);
      expect(env.MCP_ALLOWED_HOSTS).toEqual(["api.exemplo.app"]);
    });

    it.each([undefined, "", "   "])("recusa subir sem MCP_TOKEN (%j)", async (valor) => {
      vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", SEGREDO);
      vi.stubEnv("MCP_TOKEN", valor);
      vi.stubEnv("MCP_ALLOWED_HOSTS", "api.exemplo.app");

      await expect(carregarEnv()).rejects.toThrow(/MCP_TOKEN é obrigatória em produção/);
    });

    it("recusa MCP_TOKEN com menos de 32 caracteres, sem repetir o valor", async () => {
      const curto = "segredo-curto-31-caracteres-xyz";
      expect(curto).toHaveLength(31);
      vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", SEGREDO);
      vi.stubEnv("MCP_TOKEN", curto);
      vi.stubEnv("MCP_ALLOWED_HOSTS", "api.exemplo.app");

      const erro = await carregarEnv().then(
        () => null,
        (e: unknown) => e as Error,
      );
      expect(erro?.message).toMatch(/MCP_TOKEN precisa de ao menos 32 caracteres/);
      expect(erro?.message).not.toContain(curto);
    });

    it.each([undefined, ""])("recusa subir sem MCP_ALLOWED_HOSTS (%j)", async (valor) => {
      vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", SEGREDO);
      vi.stubEnv("MCP_TOKEN", TOKEN);
      vi.stubEnv("MCP_ALLOWED_HOSTS", valor);

      await expect(carregarEnv()).rejects.toThrow(/MCP_ALLOWED_HOSTS é obrigatória em produção/);
    });
  });
});

describe("env: AUTH_SECRET e CORS_ORIGINS", () => {
  it("fora de produção, AUTH_SECRET tem um padrão e CORS aceita a prévia web", async () => {
    vi.stubEnv("AUTH_SECRET", undefined);
    vi.stubEnv("CORS_ORIGINS", undefined);

    const env = await carregarEnv();
    expect(env.AUTH_SECRET.length).toBeGreaterThanOrEqual(32);
    expect(env.CORS_ORIGINS).toEqual(["http://localhost:8081", "http://127.0.0.1:8081"]);
  });

  it.each([undefined, "", "   "])("produção recusa subir sem AUTH_SECRET (%j)", async (valor) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MCP_TOKEN", TOKEN);
    vi.stubEnv("MCP_ALLOWED_HOSTS", "api.exemplo.app");
    vi.stubEnv("AUTH_SECRET", valor);

    await expect(carregarEnv()).rejects.toThrow(/AUTH_SECRET é obrigatória em produção/);
  });

  it("recusa AUTH_SECRET curto, sem repetir o valor", async () => {
    const curto = "curto-demais-para-assinar";
    vi.stubEnv("AUTH_SECRET", curto);

    const erro = await carregarEnv().then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(erro?.message).toMatch(/AUTH_SECRET precisa de ao menos 32 caracteres/);
    expect(erro?.message).not.toContain(curto);
  });

  it("produção usa o AUTH_SECRET do ambiente e nenhuma origem CORS por padrão", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MCP_TOKEN", TOKEN);
    vi.stubEnv("MCP_ALLOWED_HOSTS", "api.exemplo.app");
    vi.stubEnv("AUTH_SECRET", SEGREDO);
    vi.stubEnv("CORS_ORIGINS", undefined);
    vi.stubEnv("SIGNUP_EMAIL", "dono@exemplo.com");

    const env = await carregarEnv();
    expect(env.AUTH_SECRET).toBe(SEGREDO);
    expect(env.CORS_ORIGINS).toEqual([]);
  });

  it("CORS_ORIGINS separa por vírgula e exige esquema://host", async () => {
    vi.stubEnv("CORS_ORIGINS", " http://localhost:8081 , https://app.exemplo.com ");
    expect((await carregarEnv()).CORS_ORIGINS).toEqual(["http://localhost:8081", "https://app.exemplo.com"]);

    vi.stubEnv("CORS_ORIGINS", "localhost:8081");
    await expect(carregarEnv()).rejects.toThrow(/CORS_ORIGINS/);
  });
});

describe("env: SIGNUP_EMAIL", () => {
  it("é opcional e, quando vem, fica normalizada", async () => {
    vi.stubEnv("SIGNUP_EMAIL", undefined);
    expect((await carregarEnv()).SIGNUP_EMAIL).toBeUndefined();
    vi.stubEnv("SIGNUP_EMAIL", " Dono@Exemplo.com ");
    expect((await carregarEnv()).SIGNUP_EMAIL).toBe("dono@exemplo.com");
  });

  it("valor que não é e-mail falha na subida", async () => {
    vi.stubEnv("SIGNUP_EMAIL", "sem-arroba");
    await expect(carregarEnv()).rejects.toThrow(/SIGNUP_EMAIL precisa ser um e-mail/);
  });

  describe("em produção (repositório público: a URL e o código são conhecidos)", () => {
    function producaoValida() {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("AUTH_SECRET", SEGREDO);
      vi.stubEnv("MCP_TOKEN", TOKEN);
      vi.stubEnv("MCP_ALLOWED_HOSTS", "api.exemplo.app");
      vi.stubEnv("SIGNUP_EMAIL", "dono@exemplo.com");
    }

    it("sobe com SIGNUP_EMAIL definida (irmão positivo dos casos abaixo)", async () => {
      producaoValida();
      expect((await carregarEnv()).SIGNUP_EMAIL).toBe("dono@exemplo.com");
    });

    it.each([undefined, "", "   "])("recusa subir sem SIGNUP_EMAIL (%j)", async (valor) => {
      producaoValida();
      vi.stubEnv("SIGNUP_EMAIL", valor);
      await expect(carregarEnv()).rejects.toThrow(/SIGNUP_EMAIL é obrigatória em produção/);
    });

    it("recusa o AUTH_SECRET padrão de desenvolvimento (está no código)", async () => {
      vi.stubEnv("NODE_ENV", "test");
      vi.stubEnv("AUTH_SECRET", undefined);
      const padraoDeDev = (await carregarEnv()).AUTH_SECRET;

      producaoValida();
      vi.stubEnv("AUTH_SECRET", padraoDeDev);
      await expect(carregarEnv()).rejects.toThrow(/não pode ser o padrão público de desenvolvimento/);
    });

    it("fora de produção, o padrão de dev continua aceito", async () => {
      vi.stubEnv("NODE_ENV", "test");
      vi.stubEnv("AUTH_SECRET", undefined);
      const padraoDeDev = (await carregarEnv()).AUTH_SECRET;
      vi.stubEnv("AUTH_SECRET", padraoDeDev);
      expect((await carregarEnv()).AUTH_SECRET).toBe(padraoDeDev);
    });
  });
});

describe("env: TRUST_PROXY_HOPS", () => {
  it("padrão 0 (sem proxy); aceita inteiro ≥ 0", async () => {
    vi.stubEnv("TRUST_PROXY_HOPS", undefined);
    expect((await carregarEnv()).TRUST_PROXY_HOPS).toBe(0);
    vi.stubEnv("TRUST_PROXY_HOPS", "1");
    expect((await carregarEnv()).TRUST_PROXY_HOPS).toBe(1);
  });

  it.each(["-1", "1.5", "true", "abc"])("recusa %j", async (valor) => {
    vi.stubEnv("TRUST_PROXY_HOPS", valor);
    await expect(carregarEnv()).rejects.toThrow(/TRUST_PROXY_HOPS/);
  });
});

describe("env: push (FCM) e relógio dos lembretes", () => {
  const conta = {
    type: "service_account",
    project_id: "lifelogs-teste",
    client_email: "envio@lifelogs-teste.iam.gserviceaccount.com",
    private_key: "-----BEGIN PRIVATE KEY-----\nsegredo-que-nao-pode-vazar\n-----END PRIVATE KEY-----\n",
  };
  const base64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64");

  it("FCM_SERVICE_ACCOUNT_JSON é opcional, inclusive em produção", async () => {
    vi.stubEnv("FCM_SERVICE_ACCOUNT_JSON", undefined);
    expect((await carregarEnv()).FCM_SERVICE_ACCOUNT_JSON).toBeUndefined();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", SEGREDO);
    vi.stubEnv("MCP_TOKEN", TOKEN);
    vi.stubEnv("MCP_ALLOWED_HOSTS", "api.exemplo.app");
    vi.stubEnv("SIGNUP_EMAIL", "dono@exemplo.com");
    expect((await carregarEnv()).FCM_SERVICE_ACCOUNT_JSON).toBeUndefined();
  });

  it("lê o JSON em base64 (token_uri padrão do Google)", async () => {
    vi.stubEnv("FCM_SERVICE_ACCOUNT_JSON", base64(conta));
    expect((await carregarEnv()).FCM_SERVICE_ACCOUNT_JSON).toEqual({
      project_id: "lifelogs-teste",
      client_email: conta.client_email,
      private_key: conta.private_key,
      token_uri: "https://oauth2.googleapis.com/token",
    });
  });

  it.each([
    ["não é base64 de JSON", "isto-nao-e-json"],
    ["JSON sem a chave", base64({ ...conta, private_key: undefined })],
    ["JSON sem projeto", base64({ ...conta, project_id: "" })],
  ])("recusa %s, sem repetir o valor", async (_caso, valor) => {
    vi.stubEnv("FCM_SERVICE_ACCOUNT_JSON", valor);
    const erro = await carregarEnv().catch((e: Error) => e);
    expect(erro).toBeInstanceOf(Error);
    expect((erro as Error).message).toMatch(/FCM_SERVICE_ACCOUNT_JSON precisa ser o JSON/);
    expect((erro as Error).message).not.toContain(valor);
    expect((erro as Error).message).not.toContain("segredo-que-nao-pode-vazar");
  });

  it("LEMBRETES_ATIVOS: desligado em test, ligado fora; aceita true/false", async () => {
    vi.stubEnv("LEMBRETES_ATIVOS", undefined);
    expect((await carregarEnv()).LEMBRETES_ATIVOS).toBe(false);
    vi.stubEnv("NODE_ENV", "development");
    expect((await carregarEnv()).LEMBRETES_ATIVOS).toBe(true);
    vi.stubEnv("LEMBRETES_ATIVOS", "false");
    expect((await carregarEnv()).LEMBRETES_ATIVOS).toBe(false);
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("LEMBRETES_ATIVOS", "true");
    expect((await carregarEnv()).LEMBRETES_ATIVOS).toBe(true);
    vi.stubEnv("LEMBRETES_ATIVOS", "talvez");
    await expect(carregarEnv()).rejects.toThrow(/LEMBRETES_ATIVOS/);
  });
});
