import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { textoDoStatus } from "../src/mcp/ferramentas/get-status.js";
import { rotasDoMcp } from "../src/mcp/plugin.js";

/**
 * O /mcp de ponta a ponta: o app escuta numa porta efêmera e um `Client` do SDK
 * conecta por Streamable HTTP, como um agente faria.
 */
let app: FastifyInstance;
let cliente: Client;
let url: URL;

beforeAll(async () => {
  app = await buildApp();
  const endereco = await app.listen({ port: 0, host: "127.0.0.1" });
  url = new URL("/mcp", endereco);

  cliente = new Client({ name: "teste-lifelogs", version: "0.0.0" });
  await cliente.connect(new StreamableHTTPClientTransport(url));
});

afterAll(async () => {
  await cliente?.close();
  await app?.close();
  await prisma.$disconnect();
});

function texto(resultado: CallToolResult): string {
  const [primeiro] = resultado.content;
  return primeiro?.type === "text" ? primeiro.text : "";
}

describe("MCP em /mcp", () => {
  it("se apresenta como lifelogs", () => {
    expect(cliente.getServerVersion()?.name).toBe("lifelogs");
  });

  it("tools/list anuncia get_status, só leitura", async () => {
    const { tools } = await cliente.listTools();

    const status = tools.find((t) => t.name === "get_status");
    expect(status).toBeDefined();
    expect(status?.annotations?.readOnlyHint).toBe(true);
  });

  it("get_status responde em texto curto com o banco no ar", async () => {
    const resultado = (await cliente.callTool({ name: "get_status" })) as CallToolResult;

    expect(resultado.isError).toBeFalsy();
    expect(texto(resultado)).toBe("LifeLogs ok · banco up");
  });

  it("chamadas seguidas funcionam (sem estado, um servidor por requisição)", async () => {
    const [a, b] = await Promise.all([cliente.listTools(), cliente.listTools()]);
    expect(a.tools.length).toBe(b.tools.length);
  });

  it.each(["GET", "DELETE"] as const)("%s /mcp responde 405", async (method) => {
    const res = await app.inject({ method, url: "/mcp" });

    expect(res.statusCode).toBe(405);
    expect(res.headers["allow"]).toBe("POST");
    expect(res.json()).toMatchObject({ jsonrpc: "2.0", error: { code: -32000 } });
  });

  it("JSON malformado vira erro JSON-RPC, não o erro REST", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/mcp",
      headers: { "content-type": "application/json" },
      payload: "{nao é json",
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ jsonrpc: "2.0", error: { code: -32700 } });
  });
});

/** POST /mcp com um tools/list válido, variando só os headers de Host/Origin. */
function postMcp(alvo: FastifyInstance, headers: Record<string, string>) {
  return alvo.inject({
    method: "POST",
    url: "/mcp",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...headers,
    },
    payload: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  });
}

describe("MCP: códigos de erro do corpo", () => {
  it("media type não suportado (415) vira -32600, não parse error", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/mcp",
      headers: { "content-type": "application/xml" },
      payload: "<nao/>",
    });

    expect(res.statusCode).toBe(415);
    expect(res.json()).toMatchObject({ jsonrpc: "2.0", error: { code: -32600 } });
  });

  it("corpo JSON vazio é parse error (-32700)", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/mcp",
      headers: { "content-type": "application/json" },
      payload: "",
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ jsonrpc: "2.0", error: { code: -32700 } });
  });
});

describe("MCP: proteção contra DNS rebinding", () => {
  it.each(["localhost:3333", "127.0.0.1", "[::1]:8080", "LOCALHOST:1"])(
    "Host %s é atendido",
    async (host) => {
      const res = await postMcp(app, { host });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ jsonrpc: "2.0", id: 1, result: { tools: expect.any(Array) } });
    },
  );

  it.each(["evil.com", "evil.com:3333", "localhost.evil.com", "127.0.0.1.nip.io:80"])(
    "Host %s é recusado com 403 JSON-RPC",
    async (host) => {
      const res = await postMcp(app, { host });

      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ jsonrpc: "2.0", error: { code: -32000 }, id: null });
    },
  );

  it("Host ruim é recusado antes de ler o corpo (nem vira parse error)", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/mcp",
      headers: { host: "evil.com", "content-type": "application/json" },
      payload: "{nao é json",
    });

    expect(res.statusCode).toBe(403);
  });

  it("Origin ausente é permitida (cliente não-browser)", async () => {
    const res = await postMcp(app, { host: "localhost:3333" });

    expect(res.statusCode).toBe(200);
  });

  it.each(["http://localhost:5173", "http://127.0.0.1", "https://[::1]:8443"])(
    "Origin %s é permitida",
    async (origin) => {
      const res = await postMcp(app, { host: "localhost:3333", origin });

      expect(res.statusCode).toBe(200);
    },
  );

  it.each(["https://evil.com", "http://localhost.evil.com:3333", "null", "nao-é-url"])(
    "Origin %s é recusada com 403 JSON-RPC",
    async (origin) => {
      const res = await postMcp(app, { host: "localhost:3333", origin });

      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ jsonrpc: "2.0", error: { code: -32000 }, id: null });
    },
  );

  describe("lista configurável (produção)", () => {
    let prod: FastifyInstance;

    beforeAll(async () => {
      prod = Fastify();
      await prod.register(rotasDoMcp, {
        hostsPermitidos: ["api.lifelogs.app"],
        origensPermitidas: ["app.lifelogs.app"],
      });
      await prod.ready();
    });

    afterAll(async () => {
      await prod?.close();
    });

    it("aceita o host configurado e recusa localhost", async () => {
      expect((await postMcp(prod, { host: "api.lifelogs.app" })).statusCode).toBe(200);
      expect((await postMcp(prod, { host: "localhost" })).statusCode).toBe(403);
    });

    it("aceita a origin configurada e recusa as outras", async () => {
      const ok = await postMcp(prod, { host: "api.lifelogs.app", origin: "https://app.lifelogs.app" });
      const ruim = await postMcp(prod, { host: "api.lifelogs.app", origin: "https://evil.com" });

      expect(ok.statusCode).toBe(200);
      expect(ruim.statusCode).toBe(403);
    });
  });
});

describe("textoDoStatus", () => {
  it("formata o caso degradado", () => {
    expect(textoDoStatus({ status: "degraded", database: "down" })).toBe(
      "LifeLogs degraded · banco down",
    );
  });
});
