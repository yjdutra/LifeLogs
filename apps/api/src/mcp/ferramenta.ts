import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z, ZodError } from "zod";
import { type ContextoDoUsuario, contextoDoAgente } from "../dominio/conta/index.js";
import { ErroDeDominio } from "../lib/erros.js";

/**
 * Molde das ferramentas de produto do MCP. Cada ferramenta (uma por arquivo em
 * `ferramentas/`) declara nome, descrição, entrada (Zod, sem transformações: o `batch`
 * valida de novo) e um `executar` que só converte a entrada, chama o domínio e escreve o
 * texto da resposta. Regra nenhuma mora aqui.
 */

/** O que o servidor MCP recebe do app a cada pedido. */
export interface OpcoesDasFerramentas {
  /** Relógio de toda regra com "hoje" (testes controlam). */
  relogio: () => Date;
  /** `SIGNUP_EMAIL`: desempata quando há mais de uma conta (dev/teste). */
  emailDaConta?: string | undefined;
  /** Logger do pedido, para erros inesperados (nunca dados do usuário). */
  log?: { error(objeto: unknown, mensagem?: string): void } | undefined;
}

export interface Resultado {
  texto: string;
  /** Id principal criado ou tocado (o `batch` usa para "$N"). */
  id?: string | undefined;
  /** Terminou em erro (o `batch` que parou no meio). */
  erro?: boolean;
}

export type TipoDeFerramenta = "leitura" | "escrita" | "exclusao";

export interface Ferramenta<S extends z.ZodRawShape = z.ZodRawShape> {
  nome: string;
  titulo: string;
  descricao: string;
  entrada: S;
  tipo: TipoDeFerramenta;
  /** Repetir com a mesma entrada não muda nada além da primeira vez. */
  idempotente?: boolean;
  executar(ctx: ContextoDoUsuario, args: z.infer<z.ZodObject<S>>, opcoes: OpcoesDasFerramentas): Promise<Resultado>;
}

export function definirFerramenta<S extends z.ZodRawShape>(f: Ferramenta<S>): Ferramenta<S> {
  return f;
}

/**
 * Recusa da própria fachada (ex.: título que não confere na exclusão): sai como
 * `isError` com a mensagem, igual a uma regra do domínio.
 */
export class Recusa extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Recusa";
  }
}

const NADA_ALTERADO = " Nada foi alterado.";

/** Erro em texto que diz ao modelo o que aconteceu e o que fazer. */
export function textoDoErro(erro: unknown, tipo: TipoDeFerramenta, opcoes: OpcoesDasFerramentas): string {
  const fim = tipo === "leitura" ? "" : NADA_ALTERADO;
  if (erro instanceof Recusa) return `Recusado: ${erro.message}${fim}`;
  if (erro instanceof ErroDeDominio) {
    switch (erro.code) {
      case "RULE_VIOLATION":
        return `Recusado (RULE_VIOLATION): ${erro.message}${fim}`;
      case "NOT_FOUND":
        return (
          `Não encontrado (NOT_FOUND): ${erro.message} Confira os ids com get_today, list_agenda ` +
          `ou list_habits.${fim}`
        );
      case "CONFLICT":
        return `Conflito (CONFLICT): ${erro.message} Leia de novo e repita.${fim}`;
      default:
        return `${erro.code}: ${erro.message}${fim}`;
    }
  }
  if (erro instanceof ZodError) {
    const detalhes = erro.issues.map((i) => `${i.path.join(".") || "(entrada)"}: ${i.message}`).join("; ");
    return `Dados inválidos (VALIDATION_ERROR): ${detalhes}.${fim}`;
  }
  opcoes.log?.error({ err: erro }, "mcp: erro inesperado numa ferramenta");
  return `Erro interno do LifeLogs. Tente de novo em instantes.${fim}`;
}

/** Roda a ferramenta para o agente: conta única, `porIa: true`, erro como `isError`. */
export async function executarFerramenta(
  f: Ferramenta,
  args: unknown,
  opcoes: OpcoesDasFerramentas,
): Promise<CallToolResult> {
  try {
    const ctx = await contextoDoAgente({ agora: opcoes.relogio(), emailDaConta: opcoes.emailDaConta });
    const r = await f.executar(ctx, args as Record<string, unknown>, opcoes);
    return { content: [{ type: "text", text: r.texto }], ...(r.erro ? { isError: true } : {}) };
  } catch (erro) {
    return { content: [{ type: "text", text: textoDoErro(erro, f.tipo, opcoes) }], isError: true };
  }
}

export function registrarFerramenta<S extends z.ZodRawShape>(
  servidor: McpServer,
  opcoes: OpcoesDasFerramentas,
  f: Ferramenta<S>,
): void {
  servidor.registerTool(
    f.nome,
    {
      title: f.titulo,
      description: f.descricao,
      inputSchema: f.entrada,
      annotations: {
        readOnlyHint: f.tipo === "leitura",
        destructiveHint: f.tipo === "exclusao",
        idempotentHint: f.idempotente ?? f.tipo === "leitura",
        openWorldHint: false,
      },
    },
    // O SDK já validou `args` contra `entrada`.
    ((args: unknown) => executarFerramenta(f as unknown as Ferramenta, args, opcoes)) as never,
  );
}

/** `registrar*` de uma ferramenta, no formato da lista `FERRAMENTAS`. */
export const registrador =
  <S extends z.ZodRawShape>(f: Ferramenta<S>) =>
  (servidor: McpServer, opcoes: OpcoesDasFerramentas): void =>
    registrarFerramenta(servidor, opcoes, f);
