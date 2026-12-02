import { afterEach, describe, expect, it, vi } from "vitest";

/** `lib/env.ts` valida na importação; cada caso reimporta o módulo com outro ambiente. */
async function carregarEnv() {
  vi.resetModules();
  return (await import("../src/lib/env.js")).env;
}

/** Chave de 40 caracteres, só para teste. */
const TOKEN = "t".repeat(40);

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
    vi.stubEnv("MCP_TOKEN", TOKEN);
    vi.stubEnv("MCP_ALLOWED_HOSTS", "api.exemplo.app");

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
      vi.stubEnv("MCP_TOKEN", TOKEN);
      vi.stubEnv("MCP_ALLOWED_HOSTS", valor);

      await expect(carregarEnv()).rejects.toThrow(/MCP_ALLOWED_HOSTS/);
    },
  );

  describe("em produção", () => {
    it("sobe com chave longa e hosts", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("MCP_TOKEN", TOKEN);
      vi.stubEnv("MCP_ALLOWED_HOSTS", "api.exemplo.app");

      const env = await carregarEnv();
      expect(env.MCP_TOKEN).toBe(TOKEN);
      expect(env.MCP_ALLOWED_HOSTS).toEqual(["api.exemplo.app"]);
    });

    it.each([undefined, "", "   "])("recusa subir sem MCP_TOKEN (%j)", async (valor) => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("MCP_TOKEN", valor);
      vi.stubEnv("MCP_ALLOWED_HOSTS", "api.exemplo.app");

      await expect(carregarEnv()).rejects.toThrow(/MCP_TOKEN é obrigatória em produção/);
    });

    it("recusa MCP_TOKEN com menos de 32 caracteres, sem repetir o valor", async () => {
      const curto = "segredo-curto-31-caracteres-xyz";
      expect(curto).toHaveLength(31);
      vi.stubEnv("NODE_ENV", "production");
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
      vi.stubEnv("MCP_TOKEN", TOKEN);
      vi.stubEnv("MCP_ALLOWED_HOSTS", valor);

      await expect(carregarEnv()).rejects.toThrow(/MCP_ALLOWED_HOSTS é obrigatória em produção/);
    });
  });
});
