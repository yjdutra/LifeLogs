import { fireEvent, render, screen } from "@testing-library/react-native";

import { TemaProvider } from "@/tema/TemaProvider";

import { CalendarioMes, type CalendarioMesProps } from "../CalendarioMes";

const HOJE = "2026-12-02";

const montar = async (props: Partial<CalendarioMesProps> = {}) => {
  const aoSelecionar = jest.fn();
  const aoTrocarMes = jest.fn();
  await render(
    <TemaProvider>
      <CalendarioMes
        mes="2026-12"
        selecionado={HOJE}
        hoje={HOJE}
        aoSelecionar={aoSelecionar}
        aoTrocarMes={aoTrocarMes}
        {...props}
      />
    </TemaProvider>,
  );
  return { aoSelecionar, aoTrocarMes };
};

describe("CalendarioMes", () => {
  it("mostra o mês, as letras da semana e hoje selecionado", async () => {
    await montar();
    expect(screen.getByText("Dezembro 2026")).toBeTruthy();
    expect(screen.getAllByText("S")).toHaveLength(3);
    const hoje = screen.getByLabelText("Quarta, 2 de dezembro, hoje");
    expect(hoje.props.accessibilityState).toMatchObject({ selected: true });
  });

  it("sem o botão Hoje quando hoje está selecionado", async () => {
    await montar();
    expect(screen.queryByLabelText("Hoje")).toBeNull();
  });

  it("com outro dia selecionado, o botão Hoje volta para hoje (e para o mês dele)", async () => {
    const { aoSelecionar, aoTrocarMes } = await montar({ mes: "2027-02", selecionado: "2027-02-10" });
    await fireEvent.press(screen.getByLabelText("Hoje"));
    expect(aoTrocarMes).toHaveBeenCalledWith("2026-12");
    expect(aoSelecionar).toHaveBeenCalledWith(HOJE);
  });

  it("com hoje selecionado mas outro mês à vista, o botão Hoje aparece e volta ao mês de hoje", async () => {
    const { aoSelecionar, aoTrocarMes } = await montar({ mes: "2027-01" });
    await fireEvent.press(screen.getByLabelText("Hoje"));
    expect(aoTrocarMes).toHaveBeenCalledWith("2026-12");
    expect(aoSelecionar).toHaveBeenCalledWith(HOJE);
  });

  it("o botão Hoje no mesmo mês só seleciona", async () => {
    const { aoSelecionar, aoTrocarMes } = await montar({ selecionado: "2026-12-20" });
    await fireEvent.press(screen.getByLabelText("Hoje"));
    expect(aoTrocarMes).not.toHaveBeenCalled();
    expect(aoSelecionar).toHaveBeenCalledWith(HOJE);
  });

  it("tocar num dia do mês só seleciona", async () => {
    const { aoSelecionar, aoTrocarMes } = await montar();
    await fireEvent.press(screen.getByLabelText("Sexta, 18 de dezembro"));
    expect(aoSelecionar).toHaveBeenCalledWith("2026-12-18");
    expect(aoTrocarMes).not.toHaveBeenCalled();
  });

  it("tocar num dia de outro mês troca de mês e seleciona", async () => {
    const { aoSelecionar, aoTrocarMes } = await montar();
    // dezembro de 2026 termina numa quinta: a última linha vai até domingo, 3 de janeiro
    await fireEvent.press(screen.getByLabelText("Sexta, 1 de janeiro"));
    expect(aoTrocarMes).toHaveBeenCalledWith("2027-01");
    expect(aoSelecionar).toHaveBeenCalledWith("2027-01-01");
    // e começa numa terça: a segunda, 30 de novembro, abre a grade
    await fireEvent.press(screen.getByLabelText("Segunda, 30 de novembro"));
    expect(aoTrocarMes).toHaveBeenLastCalledWith("2026-11");
    expect(aoSelecionar).toHaveBeenLastCalledWith("2026-11-30");
  });

  it("as setas trocam de mês atravessando o ano", async () => {
    const { aoTrocarMes, aoSelecionar } = await montar();
    await fireEvent.press(screen.getByLabelText("Próximo mês"));
    expect(aoTrocarMes).toHaveBeenLastCalledWith("2027-01");
    await fireEvent.press(screen.getByLabelText("Mês anterior"));
    expect(aoTrocarMes).toHaveBeenLastCalledWith("2026-11");
    expect(aoSelecionar).not.toHaveBeenCalled();
  });

  it("marcadores: pior status no passado, neutro em hoje e no futuro, nada sem itens", async () => {
    await montar({
      marcadores: {
        "2026-11-30": "faltou",
        "2026-12-01": "feito",
        "2026-12-02": "temItens",
        "2026-12-10": "temItens",
        "2026-11-29": "semRegistro",
      },
    });
    expect(screen.getByTestId("ponto-2026-11-30-faltou")).toBeTruthy();
    expect(screen.getByTestId("ponto-2026-12-01-feito")).toBeTruthy();
    expect(screen.getByTestId("ponto-2026-12-02-neutro")).toBeTruthy();
    expect(screen.getByTestId("ponto-2026-12-10-neutro")).toBeTruthy();
    // 29 de novembro não está na grade de dezembro
    expect(screen.queryByTestId(/ponto-2026-11-29/)).toBeNull();
    expect(screen.queryByTestId(/ponto-2026-12-03/)).toBeNull();
    expect(screen.getByLabelText("Terça, 1 de dezembro, feito")).toBeTruthy();
  });
});
