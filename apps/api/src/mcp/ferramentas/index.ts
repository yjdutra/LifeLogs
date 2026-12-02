import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registrarGetStatus } from "./get-status.js";

/**
 * Uma ferramenta por arquivo nesta pasta; cada uma exporta seu `registrar*` e
 * entra nesta lista. A ferramenta só valida, chama o domínio e formata texto.
 */
export const FERRAMENTAS: ReadonlyArray<(servidor: McpServer) => void> = [registrarGetStatus];
