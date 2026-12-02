import type { ErrorResponse } from "@lifelogs/shared";

/**
 * Erro de qualquer chamada à API, com o tipo que a tela precisa para decidir o texto:
 * - `http`: a API respondeu com erro (`status` e `code` do corpo `{ error: { code, message } }`);
 * - `rede`: não chegou na API (sem conexão, DNS, servidor fora);
 * - `tempo`: passou do tempo limite;
 * - `sessao`: não há sessão (ou ela expirou e não deu para renovar).
 */
export type TipoDeErro = "http" | "rede" | "tempo" | "sessao";

export interface ProblemaDeCampo {
  /** "password" (texto, como o back manda) ou lista. */
  path: string | (string | number)[];
  message: string;
}

/** O campo de topo de um problema: "password" de "password", ["password"] ou "body.password". */
export function campoDoProblema(p: ProblemaDeCampo): string {
  const primeiro = Array.isArray(p.path) ? p.path[0] : p.path.split(".").filter((x) => x !== "body")[0];
  return String(primeiro ?? "");
}

export class ErroDaApi extends Error {
  readonly tipo: TipoDeErro;
  readonly status: number;
  readonly code: string;
  readonly issues: ProblemaDeCampo[];

  constructor(tipo: TipoDeErro, opcoes: { status?: number; code?: string; message?: string; issues?: ProblemaDeCampo[] } = {}) {
    super(opcoes.message ?? tipo);
    this.name = "ErroDaApi";
    this.tipo = tipo;
    this.status = opcoes.status ?? 0;
    this.code = opcoes.code ?? tipo;
    this.issues = opcoes.issues ?? [];
  }

  /** Sem conexão ou sem resposta a tempo: a ação pode ser tentada de novo depois. */
  get semConexao(): boolean {
    return this.tipo === "rede" || this.tipo === "tempo";
  }
}

export const ehErroDaApi = (e: unknown): e is ErroDaApi => e instanceof ErroDaApi;

/** Monta o erro de uma resposta não-ok, aceitando corpo fora do formato (ex.: proxy). */
export function erroDaResposta(status: number, corpo: unknown): ErroDaApi {
  const e = (corpo as Partial<ErrorResponse> | null)?.error;
  if (e && typeof e.code === "string") {
    return new ErroDaApi("http", { status, code: e.code, message: e.message, issues: e.issues });
  }
  return new ErroDaApi("http", { status, code: `http_${status}`, message: `HTTP ${status}` });
}

export const TEXTO_SEM_CONEXAO = "Sem conexão · tente de novo quando voltar";
export const TEXTO_ERRO_DE_ACAO = "Não foi possível concluir · Tentar de novo";

/**
 * O texto de um erro de ação (§3.0), decidido pelo `code`:
 * - sem conexão ou sem resposta a tempo → "Sem conexão";
 * - 422 `RULE_VIOLATION` → a mensagem do servidor (já escrita para o usuário);
 * - 409 `CONFLICT` e 404 → avisa que mudou em outro lugar (a tela recarrega);
 * - o resto → "Não foi possível concluir · Tentar de novo".
 */
export function textoDoErro(erro: unknown): string {
  if (!ehErroDaApi(erro)) return TEXTO_ERRO_DE_ACAO;
  if (erro.semConexao) return TEXTO_SEM_CONEXAO;
  if (erro.code === "RULE_VIOLATION" && erro.message) return erro.message;
  if (erro.code === "CONFLICT" || erro.status === 409) return "Isso mudou ao mesmo tempo em outro lugar · a tela foi atualizada";
  if (erro.code === "NOT_FOUND" || erro.status === 404) return "Não encontrado · pode ter sido apagado em outro lugar";
  if (erro.tipo === "sessao") return "Sessão encerrada · entre de novo";
  return TEXTO_ERRO_DE_ACAO;
}

/** Depois deste erro, vale recarregar a tela (o servidor tem outra versão). */
export function pedeRecarga(erro: unknown): boolean {
  return ehErroDaApi(erro) && (erro.status === 409 || erro.status === 404 || erro.code === "RULE_VIOLATION");
}
