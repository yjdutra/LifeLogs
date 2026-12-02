import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

/**
 * /mcp com chave secreta (MCP_TOKEN): o app inteiro, com o log capturado para provar
 * que nem a chave certa nem as erradas aparecem nele.
 */
const TOKEN = "chave-de-teste-0123456789abcdef-0123456789abcdef"; // 48 caracteres
const ERRADO_MESMO_TAMANHO = `${TOKEN.slice(0, -1)}X`;
const ERRADO_CURTO = "curto";
const ERRADO_LONGO = `${TOKEN}-e-mais-um-pouco`;

const linhasDoLog: string[] = [];
let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({
    mcpToken: TOKEN,
    destinoDoLog: { write: (linha) => void linhasDoLog.push(linha) },
  });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  await prisma.$disconnect();
});

/** POST /mcp com um tools/list válido e o Authorization dado (ou nenhum). */
function postMcp(authorization?: string, payload: unknown = { jsonrpc: "2.0", id: 1, method: "tools/list" }) {
  return app.inject({
    method: "POST",
    url: "/mcp",
    headers: {
      host: "localhost:3340",
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(authorization === undefined ? {} : { authorization }),
    },
    payload: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
}

function esperar401(res: Awaited<ReturnType<typeof postMcp>>) {
  expect(res.statusCode).toBe(401);
  expect(res.headers["www-authenticate"]).toBe("Bearer");
  expect(res.json()).toMatchObject({ jsonrpc: "2.0", error: { code: -32001 }, id: null });
}

describe("/mcp com MCP_TOKEN", () => {
  it("sem Authorization → 401 JSON-RPC com WWW-Authenticate: Bearer", async () => {
    esperar401(await postMcp());
  });

  it.each([
    ["errado, mesmo tamanho", `Bearer ${ERRADO_MESMO_TAMANHO}`],
    ["errado, mais curto", `Bearer ${ERRADO_CURTO}`],
    ["errado, mais longo", `Bearer ${ERRADO_LONGO}`],
    ["Bearer vazio", "Bearer "],
    ["outro esquema", `Basic ${TOKEN}`],
    ["sem esquema", TOKEN],
  ])("token %s → 401", async (_caso, authorization) => {
    esperar401(await postMcp(authorization));
  });

  it("token certo → 200 com a lista de ferramentas", async () => {
    const res = await postMcp(`Bearer ${TOKEN}`);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ jsonrpc: "2.0", id: 1, result: { tools: expect.any(Array) } });
  });

  it("o esquema não diferencia maiúsculas", async () => {
    expect((await postMcp(`bearer ${TOKEN}`)).statusCode).toBe(200);
  });

  it("a chave é conferida antes de ler o corpo (JSON quebrado sem chave dá 401, não 400)", async () => {
    esperar401(await postMcp(undefined, "{nao é json"));
    expect((await postMcp(`Bearer ${TOKEN}`, "{nao é json")).statusCode).toBe(400);
  });

  it("Host não permitido continua 403, mesmo com a chave certa", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/mcp",
      headers: { host: "evil.com", authorization: `Bearer ${TOKEN}` },
    });

    expect(res.statusCode).toBe(403);
  });

  it("GET /health continua público, sem chave e com qualquer Host", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/health",
      headers: { host: "healthcheck.railway.app" },
    });

    expect(res.statusCode).toBe(200);
  });

  it("Client do SDK com Authorization: Bearer conecta e chama get_status", async () => {
    const endereco = await app.listen({ port: 0, host: "127.0.0.1" });
    const url = new URL("/mcp", endereco);

    const semChave = new Client({ name: "teste-sem-chave", version: "0.0.0" });
    await expect(semChave.connect(new StreamableHTTPClientTransport(url))).rejects.toThrow();

    const cliente = new Client({ name: "teste-com-chave", version: "0.0.0" });
    await cliente.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: { headers: { authorization: `Bearer ${TOKEN}` } },
      }),
    );
    try {
      const { tools } = await cliente.listTools();
      expect(tools.some((t) => t.name === "get_status")).toBe(true);
    } finally {
      await cliente.close();
    }
  });

  it("o log não contém a chave, as erradas nem o header Authorization", async () => {
    // Segunda trava: mesmo quem registrar os headers à mão vê o valor redigido.
    app.log.info({ headers: { authorization: `Bearer ${TOKEN}` } }, "headers de teste");

    const log = linhasDoLog.join("");
    expect(log).toContain("mcp: 401"); // prova de que o log foi capturado
    expect(log).toContain("[redigido]");
    for (const segredo of [TOKEN, ERRADO_MESMO_TAMANHO, ERRADO_LONGO, `Bearer ${ERRADO_CURTO}`]) {
      expect(log).not.toContain(segredo);
    }
    expect(log.toLowerCase()).not.toContain("bearer ");
  });
});
