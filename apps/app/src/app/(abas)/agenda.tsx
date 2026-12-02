import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { CalendarioMes, type MarcadorDoDia } from "@/componentes/CalendarioMes";
import { EstadoVazio } from "@/componentes/EstadoVazio";
import { ItemDoDia } from "@/componentes/ItemDoDia";
import { useDados } from "@/estado/DadosProvider";
import { FolhaFormulario, FolhaItem } from "@/folhas/Folhas";
import { legendaLonga, mesDe } from "@/lib/datas";
import { estaResolvido } from "@/logica/resolvido";
import { espaco } from "@/tema/tokens";
import { Card } from "@/ui/Card";
import { FAB } from "@/ui/FAB";
import { Tela } from "@/ui/Tela";
import { Texto } from "@/ui/Texto";

/**
 * Agenda (§3.3): calendário do mês no topo, cabeçalho do dia e a lista, tudo na mesma
 * rolagem. Abre com hoje selecionado. Hoje mostra os itens do exemplo; os outros dias e os
 * marcadores do passado esperam a API.
 */
export default function Agenda() {
  const { dados, definirStatus } = useDados();
  const [selecionado, setSelecionado] = useState(dados.hoje);
  const [mes, setMes] = useState(mesDe(dados.hoje));
  const [itemAberto, setItemAberto] = useState<string | null>(null);
  const [formulario, setFormulario] = useState(false);
  const hojeVisto = useRef(dados.hoje);

  // Virada do dia: quem estava olhando "hoje" passa para o dia novo (e o mês dele);
  // quem tinha escolhido outro dia continua nele.
  useEffect(() => {
    const antigo = hojeVisto.current;
    if (antigo === dados.hoje) return;
    hojeVisto.current = dados.hoje;
    if (selecionado === antigo) {
      setSelecionado(dados.hoje);
      setMes(mesDe(dados.hoje));
    }
  }, [dados.hoje, selecionado]);

  const ehHoje = selecionado === dados.hoje;
  const passado = selecionado < dados.hoje;
  const itens = ehHoje
    ? [...dados.itens].sort((a, b) => (a.inicio ?? 24 * 60) - (b.inicio ?? 24 * 60))
    : [];
  // Mesma regra do Hoje: "não fui" também resolve o item (por isso "resolvidos").
  const resolvidos = itens.filter((i) => estaResolvido(i.status)).length;

  // Pior status do passado vem do domínio quando houver API; hoje só sabe que tem itens.
  const marcadores: Record<string, MarcadorDoDia> = dados.itens.length > 0 ? { [dados.hoje]: "temItens" } : {};

  return (
    <Tela
      titulo="Agenda"
      sobreposto={<FAB rotulo="Novo item neste dia" aoTocar={() => setFormulario(true)} />}
    >
      <CalendarioMes
        mes={mes}
        selecionado={selecionado}
        hoje={dados.hoje}
        marcadores={marcadores}
        aoSelecionar={setSelecionado}
        aoTrocarMes={setMes}
      />
      <View>
        <Texto variante="secao">{legendaLonga(selecionado)}</Texto>
        {itens.length > 0 ? (
          <Texto variante="legenda" cor="textoSecundario" numerico>
            {itens.length} {itens.length === 1 ? "item" : "itens"} · {resolvidos}{" "}
            {resolvidos === 1 ? "resolvido" : "resolvidos"}
          </Texto>
        ) : null}
      </View>
      {itens.length > 0 ? (
        <Card estilo={{ paddingVertical: espaco[1], paddingHorizontal: 0 }}>
          {itens.map((item) => (
            <ItemDoDia
              key={item.id}
              {...item}
              vinculos={item.vinculos.flatMap((v) => {
                const h = dados.habitos.find((x) => x.id === v.habitoId);
                return h ? [{ habito: h, dificuldade: v.dificuldade }] : [];
              })}
              checkInHabilitado={item.inicio === undefined || item.inicio <= dados.agoraMinutos}
              aoConcluir={() => definirStatus(item.id, item.status === "concluida" ? "pendente" : "concluida")}
              aoCheckIn={(v) => definirStatus(item.id, v ?? "pendente")}
              aoTocar={() => setItemAberto(item.id)}
            />
          ))}
        </Card>
      ) : passado ? (
        <EstadoVazio expressao="sonolenta" titulo="Nada planejado neste dia" />
      ) : (
        <EstadoVazio titulo="Nada neste dia" acao={{ texto: "Adicionar", aoTocar: () => setFormulario(true) }} />
      )}
      <FolhaItem itemId={itemAberto} aoFechar={() => setItemAberto(null)} />
      <FolhaFormulario visivel={formulario} aoFechar={() => setFormulario(false)} />
    </Tela>
  );
}
