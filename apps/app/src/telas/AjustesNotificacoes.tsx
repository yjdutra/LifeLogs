import { useState } from "react";
import { View } from "react-native";

import { textoDoErro } from "@/api/erros";
import { haptico } from "@/lib/haptico";
import { usePermissaoDeNotificacao } from "@/notificacoes/ganchos";
import { abrirAjustesDoAndroid, enviarTeste, type Permissao } from "@/notificacoes/push";
import { espaco } from "@/tema/tokens";
import { Botao } from "@/ui/Botao";
import { Card } from "@/ui/Card";
import { Interruptor } from "@/ui/Controles";
import { useFeedback } from "@/ui/Feedback";
import { Secao, Tela } from "@/ui/Tela";
import { Texto } from "@/ui/Texto";

const STATUS: Record<Permissao, string> = {
  concedida: "Ligadas neste aparelho",
  perguntar: "Ainda não autorizadas neste aparelho",
  negada: "Bloqueadas nos ajustes do Android",
  indisponivel: "Só no app instalado (não no Expo Go nem no navegador)",
};

/**
 * Ajustes › Notificações (§6.3), só o que já existe: o status da permissão do sistema
 * (o interruptor geral é só leitura; quem manda é o Android), o atalho para os ajustes do
 * Android e o push de teste. Os lembretes são por item ("Avisar" no formulário); os outros
 * tipos da §6.1 (resumo, ofensiva em risco, fechamento, IA) ainda não existem.
 */
export function AjustesNotificacoes() {
  const { permissao, pedir } = usePermissaoDeNotificacao();
  const feedback = useFeedback();
  const [enviando, setEnviando] = useState(false);
  const concedida = permissao === "concedida";

  const testar = async () => {
    setEnviando(true);
    try {
      const r = await enviarTeste();
      feedback.toast(
        r.sent > 0
          ? "Notificação de teste enviada"
          : r.failed > 0
            ? "O envio falhou agora · tente de novo"
            : "Nenhum aparelho ativo recebeu o teste",
      );
    } catch (e) {
      haptico.erro();
      feedback.toast(textoDoErro(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Tela voltar titulo="Notificações">
      <Card>
        <Interruptor
          rotulo="Notificações"
          valor={concedida}
          somenteLeitura
          dica={permissao ? STATUS[permissao] : "Conferindo…"}
        />
        {permissao === "negada" ? (
          <Botao texto="Abrir ajustes do Android" variante="texto" aoTocar={() => void abrirAjustesDoAndroid()} />
        ) : null}
        {permissao === "perguntar" ? (
          <Botao texto="Ativar notificações" variante="texto" aoTocar={() => void pedir()} />
        ) : null}
      </Card>

      <Secao titulo="Lembretes" />
      <Card>
        <View style={{ gap: espaco[3] }}>
          <Texto cor="textoSecundario">
            Ligue "Avisar" ao criar ou editar um evento ou atividade com hora. O aviso chega na hora
            escolhida, de "Na hora" a 60 min antes.
          </Texto>
          <Botao
            texto="Enviar notificação de teste"
            variante="secundario"
            carregando={enviando}
            desabilitado={!concedida}
            dica={concedida ? undefined : "Ative as notificações primeiro"}
            aoTocar={() => void testar()}
          />
        </View>
      </Card>
    </Tela>
  );
}
