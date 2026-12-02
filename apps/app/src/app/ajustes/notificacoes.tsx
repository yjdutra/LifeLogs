import { EstadoVazio } from "@/componentes/EstadoVazio";
import { Tela } from "@/ui/Tela";

/** Ajustes · Notificações (§6.3): só a rota, para o deep link lifelogs://ajustes/notificacoes. */
export default function AjustesNotificacoes() {
  return (
    <Tela voltar titulo="Notificações">
      <EstadoVazio
        expressao="sonolenta"
        titulo="Em breve"
        texto="Os avisos vêm por push do servidor. Esta tela chega junto com eles."
      />
    </Tela>
  );
}
