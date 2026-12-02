import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import ts from "typescript";

import { dadosDeExemplo } from "@/dados/exemplo";
import { TemaProvider } from "@/tema/TemaProvider";

import { proximoItemPendente } from "@/logica/acaoRapida";

import { AcaoRapidaHabito } from "../AcaoRapidaHabito";
import { BarraMeta } from "../BarraMeta";
import { HabitoLinha, HabitoMini } from "../Habitos";

/**
 * Prontidão para widget (§1.5 e §5): os componentes marcados com "W:" não podem
 * depender de animação, gesto ou efeito. Os imports são lidos com o parser do
 * TypeScript (pega import dinâmico e re-export); os identificadores, por regex.
 */
// O tsconfig do app só carrega os tipos do Jest (sem @types/node): tipagem mínima aqui.
declare const __dirname: string;
const { existsSync, readFileSync } = jest.requireActual<{
  existsSync(p: string): boolean;
  readFileSync(p: string, codificacao: "utf8"): string;
}>("fs");
const join = (...partes: string[]) => partes.join("/");
const DIR = join(__dirname, "..");
const WIDGET = [
  "AnelDoDia",
  "BarraMeta",
  "SeloOfensiva",
  "Chama",
  "BolinhasSemana",
  "ItemDoDia",
  "AlvoCheck",
  "BotoesCheckIn",
  "DificuldadeChip",
  "SeloIA",
  "Mascote",
  "AcaoRapidaHabito",
];
const MODULOS_PROIBIDOS = [
  /^@\/ui\/movimento$/,
  /^react-native-reanimated/,
  /^react-native-gesture-handler/,
  /^moti/,
  /^lottie/,
];
const IDENTIFICADORES_PROIBIDOS = /\b(Animated|Pulsar|PanResponder|onLongPress|useEffect|setTimeout|setInterval|requestAnimationFrame)\b/;

const fonte = (nome: string) => readFileSync(join(DIR, `${nome}.tsx`), "utf8");
const imports = (src: string) => ts.preProcessFile(src, true, true).importedFiles.map((f) => f.fileName);

describe("componentes de widget são estáticos", () => {
  it.each(WIDGET)("%s não importa animação nem gesto", (nome) => {
    const src = fonte(nome);
    for (const m of imports(src)) {
      expect(MODULOS_PROIBIDOS.some((p) => p.test(m)) ? m : null).toBeNull();
    }
    expect(src).not.toMatch(IDENTIFICADORES_PROIBIDOS);
  });

  it("HabitoLinha não usa Pulsar (CardHabito e HabitoMini, que não vão para widget, podem)", () => {
    const src = fonte("Habitos");
    const linha = src.slice(src.indexOf("export function HabitoLinha"));
    expect(linha).not.toMatch(IDENTIFICADORES_PROIBIDOS);
  });

  it("o próprio teste pega um import proibido (mutação)", () => {
    const mutante = `import { Pulsar } from "@/ui/movimento";\nconst x = import("react-native-reanimated");`;
    expect(imports(mutante)).toEqual(["@/ui/movimento", "react-native-reanimated"]);
    expect(mutante).toMatch(IDENTIFICADORES_PROIBIDOS);
  });

  // O catálogo (§4) lista AcaoRapidaHabito (widget Hábitos 2x2 e notificação de ofensiva em risco).
  it("AcaoRapidaHabito existe", () => {
    expect(existsSync(join(DIR, "AcaoRapidaHabito.tsx"))).toBe(true);
  });
});

const comTema = (ui: ReactNode) => render(<TemaProvider>{ui}</TemaProvider>);

describe("BarraMeta: segmentos = meta do hábito", () => {
  it.each([1, 3, 4, 12])("meta %i desenha %i segmentos", async (meta) => {
    await comTema(<BarraMeta pontos={2} meta={meta} cor="azul" />);
    expect(screen.getByRole("progressbar").props.accessibilityValue).toMatchObject({ min: 0, max: meta });
  });

  it("HabitoLinha e HabitoMini passam a meta do hábito (Leitura, meta 3, 4 pontos)", async () => {
    const leitura = dadosDeExemplo.habitos.find((h) => h.id === "h-leitura");
    if (!leitura) throw new Error("exemplo sem Leitura");
    await comTema(
      <>
        <HabitoLinha habito={leitura} />
        <HabitoMini habito={leitura} />
      </>,
    );
    for (const barra of screen.getAllByRole("progressbar")) {
      expect(barra.props.accessibilityValue).toMatchObject({ max: 3, now: 3 });
      expect(barra.props.accessibilityLabel).toBe("Meta do dia: 3/3 · +1 extra");
    }
  });
});

describe("AcaoRapidaHabito (§4)", () => {
  const ingles = dadosDeExemplo.habitos.find((h) => h.id === "h-ingles");
  if (!ingles) throw new Error("exemplo sem Inglês");

  it("com atividade vinculada pendente hoje, o botão conclui a de horário mais cedo", async () => {
    const item = proximoItemPendente("h-ingles", dadosDeExemplo.itens);
    // Inglês: Podcast às 15:00 vem antes de "Revisar flashcards" (sem horário)
    expect(item?.id).toBe("i-podcast");
    const aoConcluir = jest.fn();
    await comTema(<AcaoRapidaHabito habito={ingles} proximoItemPendente={item} aoConcluir={aoConcluir} />);
    expect(screen.getByText("Concluir Podcast em inglês na caminhada")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button"));
    expect(aoConcluir).toHaveBeenCalledWith("i-podcast");
  });

  it("sem atividade pendente, é o +1 avulso fácil", async () => {
    // Leitura: "Ler 20 páginas" já concluída; Saúde: Academia é evento (Fui/Não fui) e conta só Alongamento
    expect(proximoItemPendente("h-leitura", dadosDeExemplo.itens)).toBeUndefined();
    expect(proximoItemPendente("h-saude", dadosDeExemplo.itens)?.id).toBe("i-alongamento");
    const aoRegistrar = jest.fn();
    await comTema(<AcaoRapidaHabito habito={ingles} aoRegistrar={aoRegistrar} />);
    const botao = screen.getByRole("button", { name: "Registrar +1, fácil, em Inglês" });
    await fireEvent.press(botao);
    expect(aoRegistrar).toHaveBeenCalledTimes(1);
  });
});
