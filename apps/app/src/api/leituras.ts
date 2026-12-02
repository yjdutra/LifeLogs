import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { DataCivil } from "@/dados/tipos";

import { chaves } from "./consultas";
import { useApiDeDados } from "./dados";

/**
 * Leituras além do dia de Hoje (que mora no DadosProvider). Cada uma é uma consulta do
 * TanStack Query: cache na hora, revalida em segundo plano, invalidada pelas mutações.
 */

/** Ocorrências de um dia da Agenda (ou da folha Dia). `null` = não buscar. */
export function useDiaDaAgenda(data: DataCivil | null) {
  const api = useApiDeDados();
  return useQuery({
    queryKey: chaves.agenda.dia(data ?? ""),
    queryFn: () => api.carregarDia(data as DataCivil),
    enabled: data !== null,
  });
}

/** Marcadores do CalendarioMes (o mês anterior fica enquanto o novo carrega). */
export function useMesDaAgenda(mes: string) {
  const api = useApiDeDados();
  return useQuery({
    queryKey: chaves.agenda.mes(mes),
    queryFn: () => api.carregarMes(mes),
    placeholderData: keepPreviousData,
  });
}

/** Calendário de ofensiva de um mês: de um hábito (`habitoId`) ou o geral (`null`). */
export function useCalendario(habitoId: string | null, mes: string) {
  const api = useApiDeDados();
  return useQuery({
    queryKey: chaves.ofensiva.mes(habitoId ?? "geral", mes),
    queryFn: () => api.carregarCalendario(habitoId, mes),
    placeholderData: keepPreviousData,
  });
}

/** "O que conta para este hábito". */
export function useVinculos(habitoId: string) {
  const api = useApiDeDados();
  return useQuery({ queryKey: chaves.habitos.vinculos(habitoId), queryFn: () => api.carregarVinculos(habitoId) });
}

/** Quantos hábitos arquivados ("Arquivados (n)"). */
export function useArquivados() {
  const api = useApiDeDados();
  return useQuery({ queryKey: chaves.habitos.arquivados, queryFn: () => api.contarArquivados() });
}
