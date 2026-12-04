import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";

import { criarQueryClient } from "@/api/consultas";
import { type ApiDeDados, ContextoApiDeDados } from "@/api/dados";
import { apiLocal } from "@/api/local";
import { ItemDoDia } from "@/componentes/ItemDoDia";
import { exemploDoDia } from "@/dados/exemplo";
import type { DataCivil, Item } from "@/dados/tipos";
import { DadosProvider } from "@/estado/DadosProvider";
import { TemaProvider } from "@/tema/TemaProvider";

import { acharOcorrencia, ItemDoLink } from "../ItemDoLink";

/** Toque no lembrete: lifelogs://item/{id}?data={originalDate} abre a folha Item. */
jest.mock("expo-router", () => ({ router: { back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => false) } }));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
const mockToast = jest.fn();
jest.mock("@/ui/Feedback", () => ({ useFeedback: () => ({ snackbar: jest.fn(), toast: mockToast, celebrar: jest.fn() }) }));
jest.mock("@/lib/haptico", () => ({ haptico: { leve: jest.fn(), sucesso: jest.fn(), erro: jest.fn() } }));

const HOJE = "2026-12-02";
const base = exemploDoDia(HOJE, 14 * 60);
// Alongamento (série diária, 11:00) com lembrete de 10 min.
base.itens = base.itens.map((i) => (i.id === "i-alongamento" ? { ...i, lembrete: 10 } : i));

const ocorrencia = (o: Partial<Item>): Item => ({
  id: "i-aula",
  chave: `i-aula:${o.dataOriginal ?? "2026-12-03"}`,
  dataOriginal: "2026-12-03",
  data: "2026-12-03",
  tipo: "evento",
  titulo: "Aula de inglês",
  inicio: 19 * 60,
  fim: 20 * 60,
  status: "pendente",
  vinculos: [],
  serie: false,
  criadoPorIA: true,
  lembrete: 0,
  ...o,
});

let consultas = criarQueryClient();
let dias: Record<DataCivil, Item[]> = {};
const carregarDia = jest.fn(async (data: DataCivil) => {
  const itens = dias[data] ?? [];
  return { data, hoje: HOJE, itens, total: itens.length, resolvidos: 0 };
});
const api: ApiDeDados = { ...apiLocal, carregarDia };

const abrir = (props: { id: string; data?: string; dia?: string }) =>
  render(
    <QueryClientProvider client={consultas}>
      <ContextoApiDeDados.Provider value={api}>
        <TemaProvider>
          <DadosProvider base={base}>
            <ItemDoLink {...props} />
          </DadosProvider>
        </TemaProvider>
      </ContextoApiDeDados.Provider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  consultas = criarQueryClient();
  dias = {};
  jest.clearAllMocks();
});
afterEach(() => consultas.clear());

describe("toque no lembrete", () => {
  it("item de hoje: abre a folha Item com o sininho, sem buscar o dia", async () => {
    await abrir({ id: "i-alongamento", data: HOJE });
    expect(screen.getByText("Alongamento")).toBeTruthy();
    expect(screen.getByText("Aviso 10 min antes")).toBeTruthy();
    expect(carregarDia).not.toHaveBeenCalled();
  });

  it("item de outro dia (ex.: lembrete de amanhã cedo): busca o dia e abre", async () => {
    dias["2026-12-03"] = [ocorrencia({})];
    await abrir({ id: "i-aula", data: "2026-12-03" });
    expect(await screen.findByText("Aula de inglês")).toBeTruthy();
    expect(screen.getByText("Aviso na hora")).toBeTruthy();
    expect(carregarDia).toHaveBeenCalledWith("2026-12-03");
  });

  it("ocorrência movida: busca o dia onde ela cai e acha pela data original", async () => {
    dias["2026-12-05"] = [ocorrencia({ dataOriginal: "2026-12-03", data: "2026-12-05", titulo: "Aula movida" })];
    await abrir({ id: "i-aula", data: "2026-12-03", dia: "2026-12-05" });
    expect(await screen.findByText("Aula movida")).toBeTruthy();
    expect(carregarDia).toHaveBeenCalledWith("2026-12-05");
  });

  it("item que não existe mais: avisa e volta para Hoje", async () => {
    await abrir({ id: "i-apagado", data: "2026-12-03" });
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Este item não existe mais"));
    expect(router.replace).toHaveBeenCalledWith("/hoje");
  });

  it("fechar a folha: volta para a tela de antes, ou para Hoje se o app abriu pelo toque", async () => {
    await abrir({ id: "i-alongamento", data: HOJE });
    await fireEvent.press(screen.getAllByLabelText("Fechar")[0]!);
    expect(router.replace).toHaveBeenCalledWith("/hoje");

    (router.canGoBack as jest.Mock).mockReturnValue(true);
    await fireEvent.press(screen.getAllByLabelText("Fechar")[0]!);
    expect(router.back).toHaveBeenCalled();
  });
});

describe("acharOcorrencia", () => {
  const serie = [ocorrencia({ dataOriginal: "2026-12-02", data: "2026-12-02" }), ocorrencia({ dataOriginal: "2026-12-03" })];

  it("com a data original, só ela (a de hoje não serve para o lembrete de amanhã)", () => {
    expect(acharOcorrencia(serie, "i-aula", "2026-12-03")?.dataOriginal).toBe("2026-12-03");
    expect(acharOcorrencia(serie.slice(0, 1), "i-aula", "2026-12-03")).toBeNull();
  });

  it("sem data, a primeira do item; outro id, nada", () => {
    expect(acharOcorrencia(serie, "i-aula", null)?.dataOriginal).toBe("2026-12-02");
    expect(acharOcorrencia(serie, "i-outro", null)).toBeNull();
  });
});

describe("sininho na lista", () => {
  const linha = (o: { lembrete?: boolean; inicio?: number }) =>
    render(
      <TemaProvider>
        <ItemDoDia tipo="atividade" titulo="Duolingo" status="pendente" vinculos={[]} serie={false} criadoPorIA={false} {...o} />
      </TemaProvider>,
    );

  it("aparece ao lado da hora quando há lembrete (e o leitor de tela diz 'com aviso')", async () => {
    await linha({ lembrete: true, inicio: 8 * 60 });
    expect(screen.getByLabelText("Duolingo, 08:00, com aviso. Abrir detalhes")).toBeTruthy();
  });

  it("não aparece sem lembrete nem sem hora", async () => {
    await linha({ inicio: 8 * 60 });
    expect(screen.getByLabelText("Duolingo, 08:00. Abrir detalhes")).toBeTruthy();
    await linha({ lembrete: true });
    expect(screen.getByLabelText("Duolingo. Abrir detalhes")).toBeTruthy();
  });
});
