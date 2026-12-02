import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FERRAMENTAS } from "./ferramentas/index.js";

/**
 * Fábrica, e não instância única: um `McpServer` conecta a um só transporte, e
 * o `/mcp` sem estado cria um par servidor + transporte por requisição.
 */
export function criarServidorMcp(): McpServer {
  const servidor = new McpServer({ name: "lifelogs", version: "0.0.0" });
  for (const registrar of FERRAMENTAS) registrar(servidor);
  return servidor;
}
