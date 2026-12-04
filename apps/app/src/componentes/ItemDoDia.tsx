import { Bell, Repeat } from "lucide-react-native";
import { Pressable, View } from "react-native";

import type { Habito, StatusDoItem, TipoDeItem } from "@/dados/tipos";
import { hora } from "@/lib/datas";
import { maiorDificuldade, PONTOS_DO_NIVEL, ROTULO_DO_NIVEL } from "@/logica/dificuldade";
import { useTema } from "@/tema/TemaProvider";
import { espaco, type NivelDificuldade, raio, TOQUE_MINIMO } from "@/tema/tokens";
import { Texto } from "@/ui/Texto";

import { AlvoCheck } from "./AlvoCheck";
import { BotoesCheckIn, type ValorCheckIn } from "./BotoesCheckIn";
import { Pips } from "./DificuldadeChip";
import { Mascote } from "./Mascote";
import { SeloIA } from "./SeloIA";
import { StatusDoDia } from "./StatusDoDia";

export interface VinculoExibido {
  habito: Pick<Habito, "id" | "nome" | "mascote">;
  dificuldade: NivelDificuldade;
}

export interface ItemDoDiaProps {
  tipo: TipoDeItem;
  titulo: string;
  inicio?: number;
  fim?: number;
  diaInteiro?: boolean;
  status: StatusDoItem;
  /** 0 ou mais hábitos, cada um com a sua dificuldade. */
  vinculos: readonly VinculoExibido[];
  serie: boolean;
  criadoPorIA: boolean;
  /** Tem lembrete ("Avisar" ligado): sininho ao lado da hora. */
  lembrete?: boolean;
  pendenteSync?: boolean;
  /** Evento: o check-in na linha só vale depois do início. */
  checkInHabilitado?: boolean;
  /** Legenda extra em texto secundário (§3.2), ex.: "há 2 h". */
  legenda?: string;
  variante?: "padrao" | "compacta" | "passado";
  aoConcluir?: () => void;
  aoCheckIn?: (v: ValorCheckIn) => void;
  aoTocar?: () => void;
}

function MascotesEmpilhados({ vinculos }: { vinculos: readonly VinculoExibido[] }) {
  const { cores } = useTema();
  const mostrados = vinculos.slice(0, 3);
  return (
    <View style={{ flexDirection: "row" }}>
      {mostrados.map((v, i) => (
        <View
          key={v.habito.id}
          style={{
            marginLeft: i === 0 ? 0 : -6,
            borderRadius: raio.pill,
            backgroundColor: cores.superficie,
            padding: 1,
          }}
        >
          <Mascote forma={v.habito.mascote.forma} cor={v.habito.mascote.cor} tamanho={18} />
        </View>
      ))}
    </View>
  );
}

function rotuloHora(p: Pick<ItemDoDiaProps, "tipo" | "inicio" | "fim" | "diaInteiro">) {
  if (p.diaInteiro) return "Dia inteiro";
  if (p.inicio === undefined) return null;
  if (p.tipo === "evento" && p.fim !== undefined) return `${hora(p.inicio)}–${hora(p.fim)}`;
  return hora(p.inicio);
}

/** Rótulo de leitor de tela, ex.: "Concluir Duolingo, atividade, Inglês fácil 1 ponto". */
function rotuloAcessivel(p: ItemDoDiaProps) {
  const verbo = p.tipo === "atividade" ? (p.status === "concluida" ? "Desfazer" : "Concluir") : "Check-in de";
  const habitos = p.vinculos
    .map((v) => {
      const n = PONTOS_DO_NIVEL[v.dificuldade];
      return `${v.habito.nome} ${ROTULO_DO_NIVEL[v.dificuldade].toLowerCase()} ${n} ${n === 1 ? "ponto" : "pontos"}`;
    })
    .join(", ");
  return [`${verbo} ${p.titulo}`, p.tipo, habitos].filter(Boolean).join(", ");
}

export function ItemDoDia(props: ItemDoDiaProps) {
  const { cores } = useTema();
  const {
    tipo,
    titulo,
    status,
    vinculos,
    serie,
    criadoPorIA,
    lembrete,
    pendenteSync,
    checkInHabilitado = true,
    legenda,
    variante = "padrao",
    aoConcluir,
    aoCheckIn,
    aoTocar,
  } = props;
  const cancelado = status === "cancelado";
  const pips = maiorDificuldade(vinculos.map((v) => v.dificuldade));
  const corAlvo = pips ? cores.dificuldade[pips].cor : undefined;
  const horaTexto = rotuloHora(props);
  const compacta = variante === "compacta";

  let alvo = null;
  if (variante === "passado") {
    alvo = null;
  } else if (cancelado) {
    alvo = <View style={{ width: 48 }} />;
  } else if (tipo === "atividade") {
    alvo = (
      <AlvoCheck
        marcado={status === "concluida"}
        corBorda={corAlvo}
        pendenteSync={pendenteSync}
        aoTocar={aoConcluir}
        rotulo={rotuloAcessivel(props)}
      />
    );
  }

  const checkIn =
    tipo === "evento" && variante !== "passado" && !cancelado ? (
      <BotoesCheckIn
        valor={status === "fui" ? "fui" : status === "naoFui" ? "naoFui" : null}
        habilitado={checkInHabilitado}
        aoEscolher={aoCheckIn}
        titulo={titulo}
      />
    ) : null;

  const temMeta = vinculos.length > 0 || criadoPorIA || serie;

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        minHeight: compacta ? 44 : 60,
        paddingRight: espaco[2],
      }}
    >
      {/* evento: o check-in fica à direita; o espaço mantém a hora alinhada com as atividades */}
      {alvo ?? (tipo === "evento" && variante !== "passado" ? <View style={{ width: TOQUE_MINIMO }} /> : null)}
      <Pressable
        onPress={aoTocar}
        disabled={!aoTocar}
        accessibilityRole="button"
        accessibilityLabel={`${titulo}${horaTexto ? `, ${horaTexto}` : ""}${lembrete && horaTexto ? ", com aviso" : ""}. Abrir detalhes`}
        style={({ pressed }) => ({
          flex: 1,
          paddingVertical: compacta ? espaco[1] : espaco[2],
          paddingLeft: variante === "passado" ? espaco[3] : espaco[1],
          gap: 2,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        {horaTexto || legenda ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[2] }}>
            {horaTexto ? (
              <Texto variante="legenda" cor="textoSecundario" numerico>
                {horaTexto}
              </Texto>
            ) : null}
            {horaTexto && lembrete ? (
              <Bell size={12} color={cores.textoSecundario} strokeWidth={2.2} />
            ) : null}
            {legenda ? (
              <Texto variante="legenda" cor="textoSecundario">
                {legenda}
              </Texto>
            ) : null}
          </View>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[2] }}>
          <Texto
            variante={compacta ? "corpo" : "corpoForte"}
            cor={cancelado ? "textoTerciario" : status === "concluida" ? "textoSecundario" : "texto"}
            numberOfLines={compacta ? 1 : 2}
            style={[{ flexShrink: 1 }, cancelado && { textDecorationLine: "line-through" }]}
          >
            {titulo}
          </Texto>
          {compacta && pips ? <Pips nivel={pips} /> : null}
        </View>
        {!compacta && temMeta ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: espaco[2], marginTop: 2 }}>
            {vinculos.length > 0 ? <MascotesEmpilhados vinculos={vinculos} /> : null}
            {pips ? <Pips nivel={pips} /> : null}
            {criadoPorIA ? <SeloIA compacto /> : null}
            {serie ? <Repeat size={14} color={cores.textoTerciario} strokeWidth={2} /> : null}
          </View>
        ) : null}
      </Pressable>
      {checkIn}
      {variante === "passado" ? <StatusDoDia status={status} tipo={tipo} /> : null}
    </View>
  );
}
