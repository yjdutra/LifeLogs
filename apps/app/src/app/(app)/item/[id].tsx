import { useLocalSearchParams } from "expo-router";

import { ItemDoLink } from "@/telas/ItemDoLink";

/**
 * Item: a folha Item por cima da tela atual. Deep link lifelogs://item/{id}?data=AAAA-MM-DD
 * (toque no lembrete; `data` = data original da ocorrência, `dia` = onde cai se foi movida).
 */
export default function ItemRota() {
  const { id, data, dia } = useLocalSearchParams<{ id: string; data?: string; dia?: string }>();
  return <ItemDoLink id={id} data={data} dia={dia} />;
}
