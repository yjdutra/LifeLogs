import { useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { cliente as clientePadrao, type ClienteDaApi } from "@/api/cliente";
import type { SignupRequest, User as UsuarioApi } from "@lifelogs/shared";
import { ehErroDaApi } from "@/api/erros";
import { definirFusoDaConta } from "@/lib/relogio";
import { esquecerAparelho } from "@/notificacoes/push";
import { esquecerNoWidget } from "@/widget/atualizar";

/**
 * Sessão (§3.1): entrar uma vez e não sair mais.
 * - Abertura: com refresh guardado, renova e entra direto em Hoje. Sem conexão, entra
 *   também (o refresh continua guardado e as chamadas tentam de novo depois).
 * - Sem refresh: `GET /auth/status`; se a API não tem usuário, mostra "Criar sua conta".
 * - Refresh recusado no meio do uso: volta ao Login.
 */

export type EstadoDaSessao =
  | { fase: "carregando" }
  | { fase: "fora"; precisaCadastro: boolean; semConexao: boolean }
  | { fase: "dentro"; usuario: UsuarioApi | null };

interface ValorSessao {
  estado: EstadoDaSessao;
  usuario: UsuarioApi | null;
  entrar: (email: string, senha: string, aparelho?: string) => Promise<void>;
  cadastrar: (dados: SignupRequest) => Promise<void>;
  sair: () => Promise<void>;
  /**
   * Pergunta de novo à API se precisa de cadastro (botão "Tentar de novo" sem conexão).
   * Devolve se a API respondeu.
   */
  verificar: () => Promise<boolean>;
}

const ContextoSessao = createContext<ValorSessao | null>(null);

export function SessaoProvider({ children, cliente = clientePadrao }: { children: ReactNode; cliente?: ClienteDaApi }) {
  const qc = useQueryClient();
  const [estado, setEstado] = useState<EstadoDaSessao>({ fase: "carregando" });
  const montado = useRef(true);

  const definir = useCallback((e: EstadoDaSessao) => {
    if (!montado.current) return;
    if (e.fase === "dentro") definirFusoDaConta(e.usuario?.timezone ?? null);
    setEstado(e);
  }, []);

  const verificar = useCallback(async () => {
    try {
      const s = await cliente.status();
      definir({ fase: "fora", precisaCadastro: s.needsSignup, semConexao: false });
      return true;
    } catch (e) {
      const semConexao = !ehErroDaApi(e) || e.semConexao;
      definir({ fase: "fora", precisaCadastro: false, semConexao });
      return !semConexao;
    }
  }, [cliente, definir]);

  useEffect(() => {
    montado.current = true;
    (async () => {
      try {
        const usuario = await cliente.restaurar();
        if (usuario) return definir({ fase: "dentro", usuario });
      } catch (e) {
        // Tem refresh, mas não alcançou a API (ou ela falhou): entra com o que estiver no
        // aparelho. Refresh recusado cai no Login, logo abaixo.
        const foraDoAr = ehErroDaApi(e) && (e.semConexao || (e.tipo === "http" && e.status >= 500));
        if (foraDoAr) return definir({ fase: "dentro", usuario: null });
        // Refresh recusado: `aoPerderSessao` (abaixo) já vai verificar.
        if (ehErroDaApi(e) && e.tipo === "sessao") return;
      }
      await verificar();
    })();
    const parar = cliente.aoPerderSessao(() => {
      esquecerNoWidget();
      qc.clear();
      void verificar();
    });
    return () => {
      montado.current = false;
      parar();
    };
  }, [cliente, definir, qc, verificar]);

  const entrar = useCallback(
    async (email: string, senha: string, aparelho?: string) => {
      const usuario = await cliente.entrar({ email: email.trim(), password: senha, deviceName: aparelho });
      definir({ fase: "dentro", usuario });
    },
    [cliente, definir],
  );

  const cadastrar = useCallback(
    async (dados: SignupRequest) => {
      const usuario = await cliente.cadastrar(dados);
      definir({ fase: "dentro", usuario });
    },
    [cliente, definir],
  );

  const sair = useCallback(async () => {
    // Antes de esquecer a sessão: o DELETE /devices/:token precisa do access token.
    await esquecerAparelho(cliente);
    await cliente.sair();
    esquecerNoWidget();
    qc.clear();
    definirFusoDaConta(null);
    definir({ fase: "fora", precisaCadastro: false, semConexao: false });
  }, [cliente, definir, qc]);

  const valor = useMemo<ValorSessao>(
    () => ({
      estado,
      usuario: estado.fase === "dentro" ? estado.usuario : null,
      entrar,
      cadastrar,
      sair,
      verificar,
    }),
    [estado, entrar, cadastrar, sair, verificar],
  );

  return <ContextoSessao.Provider value={valor}>{children}</ContextoSessao.Provider>;
}

export function useSessao(): ValorSessao {
  const v = useContext(ContextoSessao);
  if (!v) throw new Error("useSessao fora do SessaoProvider");
  return v;
}
