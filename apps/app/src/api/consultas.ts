import { focusManager, QueryClient } from "@tanstack/react-query";
import { AppState, Platform } from "react-native";

import type { DataCivil } from "@/dados/tipos";

import { ehErroDaApi } from "./erros";

/**
 * Chaves do TanStack Query, por recurso. Invalidar o prefixo (ex.: `chaves.agenda.tudo`)
 * recarrega todas as consultas daquele recurso.
 */
export const chaves = {
  /** O dia de Hoje: ocorrências + hábitos + resumo + ofensiva geral (o `Dados` das telas). */
  hoje: {
    tudo: ["hoje"] as const,
    dia: (data: DataCivil) => ["hoje", data] as const,
  },
  agenda: {
    tudo: ["agenda"] as const,
    dia: (data: DataCivil) => ["agenda", "dia", data] as const,
    mes: (mes: string) => ["agenda", "mes", mes] as const,
  },
  habitos: {
    tudo: ["habitos"] as const,
    vinculos: (id: string) => ["habitos", "vinculos", id] as const,
    arquivados: ["habitos", "arquivados"] as const,
  },
  ofensiva: {
    tudo: ["ofensiva"] as const,
    /** `escopo` = id do hábito ou "geral". */
    mes: (escopo: string, mes: string) => ["ofensiva", escopo, mes] as const,
  },
} as const;

/** O que recarregar depois de cada tipo de mudança. */
export const invalidacoes = {
  item: [chaves.hoje.tudo, chaves.agenda.tudo, chaves.ofensiva.tudo, chaves.habitos.tudo],
  habito: [chaves.hoje.tudo, chaves.habitos.tudo, chaves.ofensiva.tudo],
  registro: [chaves.hoje.tudo, chaves.agenda.tudo, chaves.habitos.tudo, chaves.ofensiva.tudo],
} as const;

export async function invalidar(qc: QueryClient, lista: readonly (readonly unknown[])[]): Promise<void> {
  await Promise.all(lista.map((queryKey) => qc.invalidateQueries({ queryKey })));
}

/** Erro que não adianta repetir: a API respondeu 4xx ou a sessão acabou. */
function definitivo(erro: unknown): boolean {
  if (!ehErroDaApi(erro)) return false;
  return erro.tipo === "sessao" || (erro.tipo === "http" && erro.status >= 400 && erro.status < 500);
}

export function criarQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Mostra o cache na hora e revalida em segundo plano (§3.0).
        staleTime: 30_000,
        gcTime: 24 * 60 * 60_000,
        retry: (falhas, erro) => !definitivo(erro) && falhas < 2,
      },
      mutations: { retry: false },
    },
  });
}

/**
 * No celular, "voltar ao app" conta como foco: as consultas velhas revalidam (é o que o
 * navegador faz sozinho na prévia web).
 */
export function ligarFocoDoApp(): () => void {
  if (Platform.OS === "web") return () => undefined;
  const sub = AppState.addEventListener("change", (estado) => focusManager.setFocused(estado === "active"));
  return () => sub.remove();
}
