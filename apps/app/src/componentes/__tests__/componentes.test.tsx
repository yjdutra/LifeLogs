import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { TemaProvider } from "@/tema/TemaProvider";

import { BarraMeta } from "../BarraMeta";
import { BolinhasSemana } from "../BolinhasSemana";
import { ItemDoDia } from "../ItemDoDia";

const comTema = (ui: ReactNode) => render(<TemaProvider>{ui}</TemaProvider>);

describe("BarraMeta", () => {
  it("expõe o progresso e o rótulo para o leitor de tela", async () => {
    await comTema(<BarraMeta pontos={3} meta={4} cor="azul" />);
    expect(screen.getByLabelText("Meta do dia: 3/4 · falta 1")).toBeTruthy();
    expect(screen.getByText("3/4 · falta 1")).toBeTruthy();
  });

  it("compacta não mostra rótulo", async () => {
    await comTema(<BarraMeta pontos={6} meta={4} cor="azul" tamanho="compacta" />);
    expect(screen.queryByText(/4\/4/)).toBeNull();
    expect(screen.getByLabelText("Meta do dia: 4/4 · +2 extra")).toBeTruthy();
  });
});

describe("BolinhasSemana", () => {
  it("nomeia cada dia com o estado", async () => {
    await comTema(<BolinhasSemana dias={["metaBatida", "inativo", "pendente"]} />);
    expect(screen.getByLabelText("Segunda: meta batida")).toBeTruthy();
    expect(screen.getByLabelText("Terça: folga")).toBeTruthy();
    expect(screen.getByLabelText("Quarta: hoje, pendente")).toBeTruthy();
    expect(screen.getByLabelText("Domingo: ainda não chegou")).toBeTruthy();
  });
});

describe("ItemDoDia", () => {
  const vinculos = [
    { habito: { id: "a", nome: "Inglês", mascote: { forma: "polvo", cor: "azul" } }, dificuldade: "facil" },
    { habito: { id: "b", nome: "Saúde", mascote: { forma: "gota", cor: "verde" } }, dificuldade: "media" },
  ] as const;

  it("com dois hábitos, descreve os dois e conclui com um toque", async () => {
    const aoConcluir = jest.fn();
    await comTema(
      <ItemDoDia
        tipo="atividade"
        titulo="Podcast"
        inicio={15 * 60}
        status="pendente"
        vinculos={vinculos}
        serie={false}
        criadoPorIA
        aoConcluir={aoConcluir}
      />,
    );
    const alvo = screen.getByLabelText(
      "Concluir Podcast, atividade, Inglês fácil 1 ponto, Saúde média 2 pontos",
    );
    // os pips mostram a maior dificuldade
    expect(screen.getByLabelText("Média, 2 pontos")).toBeTruthy();
    await fireEvent.press(alvo);
    expect(aoConcluir).toHaveBeenCalledTimes(1);
  });

  it("evento antes do início não aceita check-in na linha", async () => {
    await comTema(
      <ItemDoDia
        tipo="evento"
        titulo="Academia"
        inicio={18 * 60}
        fim={19 * 60}
        status="pendente"
        vinculos={[]}
        serie
        criadoPorIA={false}
        checkInHabilitado={false}
        aoCheckIn={jest.fn()}
      />,
    );
    expect(screen.getByLabelText("Academia: check-in depois do início")).toBeTruthy();
    expect(screen.queryByLabelText("Fui a Academia")).toBeNull();
  });
});
