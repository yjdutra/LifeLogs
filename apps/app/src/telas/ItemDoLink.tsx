import { router } from "expo-router";
import { useEffect, useRef } from "react";

import { textoDoErro } from "@/api/erros";
import { useDiaDaAgenda } from "@/api/leituras";
import { useRegistrarNoDia } from "@/api/mutacoes";
import type { DataCivil, Item, StatusDoItem } from "@/dados/tipos";
import { useDados } from "@/estado/DadosProvider";
import { FolhaItem } from "@/folhas/Folhas";
import { useFeedback } from "@/ui/Feedback";

const DATA_VALIDA = /^\d{4}-\d{2}-\d{2}$/;
const valida = (d: string | undefined): DataCivil | null => (d && DATA_VALIDA.test(d) ? d : null);

/**
 * A ocorrência do link. Com a data original, só ela (numa série diária, a de hoje não serve
 * para o lembrete de amanhã às 00:10); sem data, a primeira do item.
 */
export function acharOcorrencia(itens: readonly Item[], id: string, original: DataCivil | null): Item | null {
  const doItem = itens.filter((i) => i.id === id);
  if (!original) return doItem[0] ?? null;
  return doItem.find((i) => i.dataOriginal === original) ?? null;
}

/**
 * `lifelogs://item/{id}?data={originalDate}` (toque no lembrete; `dia` = onde cai, se foi
 * movida): a folha Item por cima da tela em que o app estiver. Se a ocorrência está em Hoje,
 * usa o DadosProvider (mesmo otimista da tela Hoje); senão (outro dia, ou criada há pouco por
 * um agente e Hoje ainda não recarregou), vem de `GET /agenda/day`.
 */
export function ItemDoLink({ id, data, dia }: { id: string; data?: string; dia?: string }) {
  const { dados, definirStatus } = useDados();
  const feedback = useFeedback();
  const original = valida(data);
  const onde = valida(dia) ?? original ?? dados.hoje;
  const deHoje = acharOcorrencia(dados.itens, id, original);
  const consulta = useDiaDaAgenda(deHoje ? null : onde);
  const registrar = useRegistrarNoDia(onde);
  const doDia = consulta.data ? acharOcorrencia(consulta.data.itens, id, original) : null;
  const item = deHoje ?? doDia;
  const avisou = useRef(false);

  const fechar = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/hoje");
  };

  // Item apagado (ou de outra conta) ou API fora: avisa e volta.
  const falhou = !item && (consulta.isError || (!!consulta.data && !doDia));
  const erro = consulta.isError ? textoDoErro(consulta.error) : null;
  useEffect(() => {
    if (!falhou || avisou.current) return;
    avisou.current = true;
    feedback.toast(erro ?? "Este item não existe mais");
    if (router.canGoBack()) router.back();
    else router.replace("/hoje");
  }, [falhou, erro, feedback]);

  const mudarStatus = (status: StatusDoItem) => {
    if (!item || status === item.status) return;
    if (deHoje) definirStatus(item.chave, status);
    else registrar.mutate({ item, status });
  };

  return <FolhaItem item={item} hoje={dados.hoje} aoMudarStatus={mudarStatus} aoFechar={fechar} />;
}
