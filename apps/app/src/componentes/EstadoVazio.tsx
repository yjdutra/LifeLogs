import type { ReactNode } from "react";
import { View } from "react-native";

import type { ExpressaoMascote, MascoteInfo } from "@/dados/tipos";
import { espaco } from "@/tema/tokens";
import { Botao } from "@/ui/Botao";
import { Texto } from "@/ui/Texto";

import { Mascote } from "./Mascote";

export interface EstadoVazioProps {
  mascote?: MascoteInfo;
  expressao?: ExpressaoMascote;
  titulo: string;
  texto?: string;
  /** Uma ação primária. */
  acao?: { texto: string; aoTocar?: () => void; desabilitado?: boolean };
  acaoSecundaria?: { texto: string; aoTocar: () => void };
  children?: ReactNode;
}

/** Vazio: mascote, título curto, uma frase e uma ação primária (§3.0). */
export function EstadoVazio({
  mascote = { forma: "polvo", cor: "roxo" },
  expressao = "neutra",
  titulo,
  texto,
  acao,
  acaoSecundaria,
  children,
}: EstadoVazioProps) {
  return (
    <View style={{ alignItems: "center", paddingVertical: espaco[8], paddingHorizontal: espaco[6], gap: espaco[3] }}>
      <Mascote forma={mascote.forma} cor={mascote.cor} expressao={expressao} tamanho={80} />
      <Texto variante="secao" alinhar="center">
        {titulo}
      </Texto>
      {texto ? (
        <Texto cor="textoSecundario" alinhar="center">
          {texto}
        </Texto>
      ) : null}
      {children}
      {acao || acaoSecundaria ? (
        <View style={{ gap: espaco[2], alignSelf: "stretch", marginTop: espaco[2] }}>
          {acao ? (
            <Botao
              texto={acao.texto}
              aoTocar={acao.aoTocar}
              desabilitado={acao.desabilitado}
              dica={acao.desabilitado ? "Chega com a API" : undefined}
            />
          ) : null}
          {acaoSecundaria ? (
            <Botao texto={acaoSecundaria.texto} aoTocar={acaoSecundaria.aoTocar} variante="secundario" />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
