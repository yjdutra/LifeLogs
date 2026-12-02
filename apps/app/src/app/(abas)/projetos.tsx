import { EstadoVazio } from "@/componentes/EstadoVazio";
import { Botao } from "@/ui/Botao";
import { Tela } from "@/ui/Tela";

/** Projetos (§3.7): estrutura e estado vazio. Kanban, cards e etapas chegam com a API. */
export default function Projetos() {
  return (
    <Tela
      titulo="Projetos"
      direita={<Botao texto="Novo projeto" variante="texto" desabilitado dica="Chega com a API" />}
    >
      <EstadoVazio
        mascote={{ forma: "quadrado", cor: "roxo" }}
        titulo="Nenhum projeto ainda"
        texto="Organize ideias em quadros com etapas."
        acao={{ texto: "Novo projeto", desabilitado: true }}
      />
    </Tela>
  );
}
