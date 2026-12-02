import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { DataCivil, DiaDaAgenda, Item, StatusDoItem } from "@/dados/tipos";
import { legendaCurta } from "@/lib/datas";
import { haptico } from "@/lib/haptico";
import { useFeedback } from "@/ui/Feedback";

import { chaves, invalidacoes, invalidar } from "./consultas";
import type { EdicaoDeItem, Escopo, PedidoDeHabito, PedidoDeItem } from "./contrato";
import { type ExcecaoDescartada, useApiDeDados } from "./dados";
import { pedeRecarga, textoDoErro } from "./erros";

/**
 * Mutações dos formulários: chamam `apiDeDados` e, no sucesso, invalidam as chaves do
 * recurso (as telas recarregam). Erro de ação (§3.0): toast com o texto do erro
 * (`textoDoErro`: a mensagem do servidor numa regra violada) + háptico de erro; o
 * formulário continua aberto com o que foi digitado.
 */
function useMutacao<V, R>(fn: (v: V) => Promise<R>, recarregar: readonly (readonly unknown[])[]) {
  const qc = useQueryClient();
  const feedback = useFeedback();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => invalidar(qc, recarregar),
    onError: (erro) => {
      haptico.erro();
      feedback.toast(textoDoErro(erro));
      if (pedeRecarga(erro)) void invalidar(qc, recarregar);
    },
  });
}

/** "2 ocorrências alteradas à parte voltaram à série: 5 de dez. (estava em 6 de dez.)". */
export function textoDasExcecoes(avisos: readonly ExcecaoDescartada[]): string | null {
  if (avisos.length === 0) return null;
  const n = avisos.length;
  const datas = avisos
    .slice(0, 3)
    .map((a) => `${legendaCurta(a.dataOriginal)}${a.movidaPara ? ` (estava em ${legendaCurta(a.movidaPara)})` : ""}`)
    .join(", ");
  const resto = n > 3 ? ` e mais ${n - 3}` : "";
  return `${n === 1 ? "1 ocorrência alterada à parte voltou" : `${n} ocorrências alteradas à parte voltaram`} à série: ${datas}${resto}`;
}

export const useCriarItem = () => {
  const api = useApiDeDados();
  return useMutacao((p: PedidoDeItem) => api.criarItem(p), invalidacoes.item);
};

/** Editar; avisa (`discardedExceptions`) quando uma edição de série descarta mudanças próprias. */
export const useEditarItem = () => {
  const api = useApiDeDados();
  const feedback = useFeedback();
  return useMutacao(async (v: { id: string; edicao: EdicaoDeItem }) => {
    const r = await api.editarItem(v.id, v.edicao);
    const aviso = textoDasExcecoes(r.avisos);
    if (aviso) feedback.snackbar(aviso);
    return r;
  }, invalidacoes.item);
};

export const useExcluirItem = () => {
  const api = useApiDeDados();
  return useMutacao(
    (v: { id: string; escopo: Escopo; dataOriginal?: DataCivil }) => api.excluirItem(v.id, v.escopo, v.dataOriginal),
    invalidacoes.item,
  );
};

export const useCriarHabito = () => {
  const api = useApiDeDados();
  return useMutacao((p: PedidoDeHabito) => api.criarHabito(p), invalidacoes.habito);
};

export const useEditarHabito = () => {
  const api = useApiDeDados();
  return useMutacao((v: { id: string; pedido: PedidoDeHabito }) => api.editarHabito(v.id, v.pedido), invalidacoes.habito);
};

export const useArquivarHabito = () => {
  const api = useApiDeDados();
  return useMutacao((id: string) => api.arquivarHabito(id), invalidacoes.habito);
};

/**
 * Registro numa ocorrência de outro dia (Agenda, folha Dia): otimista na lista do dia,
 * desfeito com toast se a API recusar; no fim recarrega Hoje, Agenda, hábitos e ofensiva.
 */
export const useRegistrarNoDia = (data: DataCivil) => {
  const api = useApiDeDados();
  const qc = useQueryClient();
  const feedback = useFeedback();
  const chave = chaves.agenda.dia(data);
  return useMutation({
    mutationFn: (v: { item: Item; status: StatusDoItem }) => api.registrar(v.item.id, v.item.dataOriginal, v.status),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: chave });
      const antes = qc.getQueryData<DiaDaAgenda>(chave);
      qc.setQueryData<DiaDaAgenda>(chave, (d) =>
        d && { ...d, itens: d.itens.map((i) => (i.chave === v.item.chave ? { ...i, status: v.status } : i)) },
      );
      haptico.leve();
      return { antes };
    },
    onError: (erro, _v, ctx) => {
      if (ctx?.antes) qc.setQueryData(chave, ctx.antes);
      haptico.erro();
      feedback.toast(textoDoErro(erro));
    },
    onSettled: () => invalidar(qc, invalidacoes.registro),
  });
};
