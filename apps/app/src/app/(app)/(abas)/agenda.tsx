import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { useMesDaAgenda } from "@/api/leituras";
import { CalendarioMes } from "@/componentes/CalendarioMes";
import { EstadoVazio } from "@/componentes/EstadoVazio";
import { ItemDoDia } from "@/componentes/ItemDoDia";
import { useDados } from "@/estado/DadosProvider";
import { contagemDoDia, ListaDoDia, ordenarDoDia, vinculosExibidos } from "@/folhas/DiaDaAgenda";
import { FolhaFormulario, FolhaItem } from "@/folhas/Folhas";
import { legendaLonga, mesDe } from "@/lib/datas";
import { espaco } from "@/tema/tokens";
import { Card } from "@/ui/Card";
import { FAB } from "@/ui/FAB";
import { Tela } from "@/ui/Tela";
import { Texto } from "@/ui/Texto";

/**
 * Agenda (§3.3): calendário do mês no topo (marcadores de `GET /agenda/month`), cabeçalho
 * do dia e a lista, tudo na mesma rolagem. Abre com hoje selecionado. Hoje usa os dados do
 * DadosProvider (mesmo otimista da tela Hoje); os outros dias vêm de `GET /agenda/day`.
 */
export default function Agenda() {
  const { dados, definirStatus } = useDados();
  const [selecionado, setSelecionado] = useState(dados.hoje);
  const [mes, setMes] = useState(mesDe(dados.hoje));
  const [itemAberto, setItemAberto] = useState<string | null>(null);
  const [formulario, setFormulario] = useState(false);
  const hojeVisto = useRef(dados.hoje);
  const marcadores = useMesDaAgenda(mes).data;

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
  const itens = ehHoje ? ordenarDoDia(dados.itens) : [];
  const contagem = ehHoje ? contagemDoDia(itens) : null;

  return (
    <Tela titulo="Agenda" sobreposto={<FAB rotulo="Novo item neste dia" aoTocar={() => setFormulario(true)} />}>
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
        {contagem ? (
          <Texto variante="legenda" cor="textoSecundario" numerico>
            {contagem}
          </Texto>
        ) : null}
      </View>
      {!ehHoje ? (
        <ListaDoDia key={selecionado} data={selecionado} comCabecalho />
      ) : itens.length > 0 ? (
        <Card estilo={{ paddingVertical: espaco[1], paddingHorizontal: 0 }}>
          {itens.map((item) => (
            <ItemDoDia
              key={item.chave}
              tipo={item.tipo}
              titulo={item.titulo}
              inicio={item.inicio}
              fim={item.fim}
              diaInteiro={item.diaInteiro}
              status={item.status}
              serie={item.serie}
              criadoPorIA={item.criadoPorIA}
              lembrete={item.lembrete != null}
              pendenteSync={item.pendenteSync}
              vinculos={vinculosExibidos(item, dados.habitos)}
              checkInHabilitado={item.inicio === undefined || item.inicio <= dados.agoraMinutos}
              aoConcluir={() => definirStatus(item.chave, item.status === "concluida" ? "pendente" : "concluida")}
              aoCheckIn={(v) => definirStatus(item.chave, v ?? "pendente")}
              aoTocar={() => setItemAberto(item.chave)}
            />
          ))}
        </Card>
      ) : (
        <EstadoVazio titulo="Nada neste dia" acao={{ texto: "Adicionar", aoTocar: () => setFormulario(true) }} />
      )}
      <FolhaItem
        item={itemAberto ? (dados.itens.find((i) => i.chave === itemAberto) ?? null) : null}
        aoMudarStatus={(s) => itemAberto && definirStatus(itemAberto, s)}
        aoFechar={() => setItemAberto(null)}
      />
      <FolhaFormulario visivel={formulario} dataInicial={selecionado} aoFechar={() => setFormulario(false)} />
    </Tela>
  );
}
