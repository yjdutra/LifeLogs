import type { LoginRequest, SessionResponse, SignupRequest, User } from "@lifelogs/shared";

import { armazenamentoSeguro, type ArmazenamentoDeToken } from "./armazenamento";
import { TEMPO_LIMITE_MS, urlDaApi } from "./config";
import { ROTAS_AUTH } from "./contrato";
import { ErroDaApi, erroDaResposta } from "./erros";

/**
 * Cliente HTTP da API.
 * - Access token só em memória; refresh token no armazenamento seguro.
 * - 401 numa rota autenticada: renova a sessão UMA vez (as outras requisições que derem 401
 *   no meio esperam a mesma renovação) e repete a requisição com o token novo.
 * - Refresh recusado: limpa tudo e avisa quem ouve `aoPerderSessao` (a tela vai ao Login).
 * - Erros sempre como `ErroDaApi` (http · rede · tempo · sessao).
 */

export type Metodo = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export interface OpcoesDeRequisicao {
  metodo?: Metodo;
  corpo?: unknown;
  /** Padrão: true. Rotas de /auth são públicas. */
  autenticada?: boolean;
}

export interface OpcoesDoCliente {
  baseUrl?: string;
  fetch?: typeof fetch;
  armazenamento?: ArmazenamentoDeToken;
  tempoLimiteMs?: number;
}

interface Resposta {
  status: number;
  ok: boolean;
  corpo: unknown;
}

function lerJson(texto: string): unknown {
  if (!texto) return null;
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

export function criarCliente(opcoes: OpcoesDoCliente = {}) {
  const baseUrl = urlDaApi(opcoes.baseUrl);
  const buscar = opcoes.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const armazenamento = opcoes.armazenamento ?? armazenamentoSeguro;
  const tempoLimite = opcoes.tempoLimiteMs ?? TEMPO_LIMITE_MS;

  let accessToken: string | null = null;
  let usuario: User | null = null;
  let renovando: Promise<string> | null = null;
  const ouvintesDePerda = new Set<() => void>();

  async function enviar(caminho: string, metodo: Metodo, corpo: unknown, token: string | null): Promise<Resposta> {
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), tempoLimite);
    try {
      const headers: Record<string, string> = { accept: "application/json" };
      if (corpo !== undefined) headers["content-type"] = "application/json";
      if (token) headers.authorization = `Bearer ${token}`;
      const resp = await buscar(`${baseUrl}${caminho}`, {
        method: metodo,
        headers,
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: controle.signal,
      });
      const texto = await resp.text();
      return { status: resp.status, ok: resp.ok, corpo: lerJson(texto) };
    } catch (e) {
      if (controle.signal.aborted) {
        throw new ErroDaApi("tempo", { message: "A API demorou demais para responder" });
      }
      throw new ErroDaApi("rede", { message: e instanceof Error ? e.message : "Sem conexão" });
    } finally {
      clearTimeout(timer);
    }
  }

  async function guardar(sessao: SessionResponse): Promise<User> {
    accessToken = sessao.accessToken;
    usuario = sessao.user;
    await armazenamento.gravar(sessao.refreshToken);
    return sessao.user;
  }

  async function limpar(): Promise<void> {
    accessToken = null;
    usuario = null;
    await armazenamento.apagar();
  }

  async function perderSessao(erro: ErroDaApi): Promise<never> {
    await limpar();
    for (const f of ouvintesDePerda) f();
    throw new ErroDaApi("sessao", { status: erro.status, code: erro.code, message: erro.message });
  }

  /** Uma renovação por vez: quem chegar durante uma em andamento espera a mesma. */
  function renovar(): Promise<string> {
    if (!renovando) {
      renovando = (async () => {
        const refreshToken = await armazenamento.ler();
        if (!refreshToken) throw new ErroDaApi("sessao", { message: "Sem sessão" });
        const r = await enviar(ROTAS_AUTH.refresh, "POST", { refreshToken }, null);
        if (!r.ok) {
          const erro = erroDaResposta(r.status, r.corpo);
          // 4xx: refresh inválido, expirado ou revogado. 5xx: a sessão continua; tenta depois.
          if (r.status >= 400 && r.status < 500) return perderSessao(erro);
          throw erro;
        }
        await guardar(r.corpo as SessionResponse);
        return (r.corpo as SessionResponse).accessToken;
      })().finally(() => {
        renovando = null;
      });
    }
    return renovando;
  }

  async function requisitar<T>(caminho: string, op: OpcoesDeRequisicao = {}): Promise<T> {
    const metodo = op.metodo ?? (op.corpo === undefined ? "GET" : "POST");
    if (op.autenticada === false) {
      const r = await enviar(caminho, metodo, op.corpo, null);
      if (!r.ok) throw erroDaResposta(r.status, r.corpo);
      return r.corpo as T;
    }
    const token = accessToken ?? (await renovar());
    let r = await enviar(caminho, metodo, op.corpo, token);
    if (r.status === 401) {
      // Se outra requisição já renovou enquanto esta estava no ar, usa o token novo.
      const novo = accessToken && accessToken !== token ? accessToken : await renovar();
      r = await enviar(caminho, metodo, op.corpo, novo);
      if (r.status === 401) return perderSessao(erroDaResposta(r.status, r.corpo));
    }
    if (!r.ok) throw erroDaResposta(r.status, r.corpo);
    return r.corpo as T;
  }

  return {
    baseUrl,
    requisitar,
    renovar,

    /** Precisa criar a conta (nenhum usuário ainda) ou só entrar. */
    status: () => requisitar<{ needsSignup: boolean }>(ROTAS_AUTH.status, { autenticada: false }),

    async entrar(dados: LoginRequest): Promise<User> {
      const s = await requisitar<SessionResponse>(ROTAS_AUTH.login, { corpo: dados, autenticada: false });
      return guardar(s);
    },

    async cadastrar(dados: SignupRequest): Promise<User> {
      const s = await requisitar<SessionResponse>(ROTAS_AUTH.signup, { corpo: dados, autenticada: false });
      return guardar(s);
    },

    /**
     * Abertura do app: com refresh guardado, renova e devolve o usuário; sem refresh, null.
     * Sem conexão, lança `ErroDaApi` de rede/tempo e o refresh continua guardado.
     */
    async restaurar(): Promise<User | null> {
      if (!(await armazenamento.ler())) return null;
      await renovar();
      return usuario;
    },

    /** Sai: esquece os tokens na hora e avisa a API (sem esperar nem falhar por ela). */
    async sair(): Promise<void> {
      const refreshToken = await armazenamento.ler();
      await limpar();
      if (refreshToken) {
        enviar(ROTAS_AUTH.logout, "POST", { refreshToken }, null).catch(() => undefined);
      }
    },

    usuario: () => usuario,
    temAccessToken: () => accessToken !== null,

    /** Chamado quando a sessão se perde sozinha (refresh recusado). Devolve o cancelamento. */
    aoPerderSessao(f: () => void): () => void {
      ouvintesDePerda.add(f);
      return () => ouvintesDePerda.delete(f);
    },
  };
}

export type ClienteDaApi = ReturnType<typeof criarCliente>;

/** O cliente do app (URL de `EXPO_PUBLIC_API_URL`). */
export const cliente = criarCliente();
