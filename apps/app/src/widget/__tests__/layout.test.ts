import AsyncStorage from "@react-native-async-storage/async-storage";

import { definirFusoDaConta } from "@/lib/relogio";

import type { Exibicao } from "../estado";
import { montarLayout } from "../layout";
import { prepararWidgets } from "../preparar";
import { escalaDoPalco, svgDaArte } from "../svg";

const REF = { largura: 250, altura: 110, escalaDaFonte: 1 };
const ofensiva = (p: Partial<Extract<Exibicao, { tipo: "ofensiva" }>> = {}): Exibicao => ({
  tipo: "ofensiva",
  estado: "ativa",
  periodo: "tarde",
  hoje: "2026-12-02",
  dias: 12,
  dadosDe: null,
  ...p,
});

describe("escala do palco (§2.3)", () => {
  it.each([
    [250, 110, 1, false],
    [260, 120, 1.0909, false], // limitado pela altura
    [200, 110, 0.6557, false], // limitado pela largura
    [180, 110, 0.6, true], // bruta 0,49: mínimo 0,6 e só o mascote
    [150, 70, 0.6, true],
  ])("%i×%i → s=%f, só mascote=%s", (w, h, s, so) => {
    const r = escalaDoPalco(w, h);
    expect(r.escala).toBeCloseTo(s, 3);
    expect(r.soMascote).toBe(so);
  });

  it("palco ancorado embaixo à direita e fundo esticado no tamanho real", () => {
    const svg = svgDaArte("ativa-tarde-01", 220, 100);
    expect(svg).toContain('width="220" height="100" viewBox="0 0 220 100"');
    expect(svg).toContain('<rect width="220" height="100" fill="url(#fundo-degrade)"/>');
    const s = Math.min(100 / 110, 100 / 122);
    expect(svg).toContain(`translate(${Math.round((220 - 122 * s) * 100) / 100} ${Math.round((100 - 110 * s) * 100) / 100})`);
  });

  it("abaixo de 0,6 os objetos de cena somem", () => {
    expect(svgDaArte("risco-noite-01", 250, 110)).toContain('class="cena"');
    expect(svgDaArte("risco-noite-01", 170, 110)).not.toContain('class="cena"');
    expect(svgDaArte("risco-noite-01", 170, 110)).toContain('class="mascote"');
  });
});

describe("montarLayout", () => {
  it("ativa em fundo claro: chama acesa, número #C2410C e frase escura", () => {
    const l = montarLayout(ofensiva(), "ativa-tarde-01", REF);
    expect(l.texto).toMatchObject({
      tipo: "ofensiva",
      numero: "12",
      corNumero: "#C2410C",
      corFrase: "#1B1B22",
      frase: "Ofensiva garantida!",
      tamanhoNumero: 34,
      linhasFrase: 2,
    });
    expect(l.texto.tipo === "ofensiva" && l.texto.chamaSvg).toContain("#FF5A1F");
    expect(l.arteSvg).not.toContain("fill-opacity=\"0.35\""); // sem selo
  });

  it("ativa à noite: número #FF8A1F", () => {
    expect(montarLayout(ofensiva({ periodo: "noite" }), "ativa-noite-02", REF).texto).toMatchObject({ corNumero: "#FF8A1F" });
  });

  it("em risco: tudo branco e chama com selo", () => {
    const l = montarLayout(ofensiva({ estado: "risco" }), "risco-noite-01", REF);
    expect(l.texto).toMatchObject({ corNumero: "#FFFFFF", corFrase: "#FFFFFF", frase: "Última chance!" });
    expect(l.texto.tipo === "ofensiva" && l.texto.chamaSvg).toContain("#E11D48");
  });

  it("folga: arte de ativa, frase 'Hoje é folga', chama apagada na tinta", () => {
    const l = montarLayout(ofensiva({ estado: "folga" }), "ativa-manha-02", REF);
    expect(l.texto).toMatchObject({ frase: "Hoje é folga", corNumero: "#1B1B22" });
    expect(l.texto.tipo === "ofensiva" && l.texto.chamaSvg).toContain('fill-opacity="0.4"');
    const noite = montarLayout(ofensiva({ estado: "folga" }), "ativa-noite-01", REF);
    expect(noite.texto).toMatchObject({ corNumero: "#FFFFFF" });
    expect(noite.texto.tipo === "ofensiva" && noite.texto.chamaSvg).toContain('fill-opacity="0.5"');
  });

  it("começar: 0 com a tinta da arte", () => {
    expect(montarLayout(ofensiva({ estado: "comecar", dias: 0 }), "comecar-manha", REF).texto).toMatchObject({
      numero: "0",
      corNumero: "#1B1B22",
      frase: "Acenda sua 1ª chama!",
    });
  });

  it("altura < 96: número 28 e frase em 1 linha", () => {
    expect(montarLayout(ofensiva(), "ativa-tarde-01", { largura: 250, altura: 90, escalaDaFonte: 1 }).texto).toMatchObject({
      tamanhoNumero: 28,
      linhasFrase: 1,
    });
  });

  it("fonte do sistema acima de 115%: frase em 1 linha", () => {
    expect(montarLayout(ofensiva(), "ativa-tarde-01", { ...REF, escalaDaFonte: 1.3 }).texto).toMatchObject({ linhasFrase: 1 });
    expect(montarLayout(ofensiva(), "ativa-tarde-01", { ...REF, escalaDaFonte: 1.15 }).texto).toMatchObject({ linhasFrase: 2 });
  });

  it("dados antigos: selo na arte e hora na descrição", () => {
    const l = montarLayout(ofensiva({ estado: "risco", dadosDe: "14:05" }), "risco-tarde-01", REF);
    expect(l.arteSvg).toContain('fill-opacity="0.35"');
    expect(l.descricao).toContain("Dados de 14:05.");
  });

  it("neutra: mascote roxo, frase branca e sem número", () => {
    const l = montarLayout({ tipo: "neutra", frase: "Entre no LifeLogs" }, "ativa-tarde-01", REF);
    expect(l.arte).toBe("neutra");
    expect(l.arteSvg).toContain("#A78BFA");
    expect(l.texto).toEqual({ tipo: "neutra", frase: "Entre no LifeLogs", cor: "#FFFFFF" });
  });
});

describe("prepararWidgets (sorteio guardado no aparelho)", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    definirFusoDaConta("America/Sao_Paulo");
  });
  afterAll(() => definirFusoDaConta(null));

  const leitura = {
    data: "2026-12-02",
    fuso: "America/Sao_Paulo",
    dias: 12,
    mantidaHoje: false,
    folgaHoje: false,
    lidoEm: Date.parse("2026-12-02T17:00:00Z"),
  };

  it("a arte não troca entre atualizações do mesmo período e troca no período seguinte", async () => {
    const tarde = new Date("2026-12-02T17:00:00Z"); // 14:00
    const [a] = await prepararWidgets({ tipo: "dados", leitura }, [REF], tarde);
    for (let i = 0; i < 5; i++) {
      const [b] = await prepararWidgets({ tipo: "dados", leitura }, [REF], new Date(tarde.getTime() + i * 30 * 60_000));
      expect(b?.arte).toBe(a?.arte);
    }
    expect(a?.arte).toMatch(/^risco-tarde-/);
    const [noite] = await prepararWidgets({ tipo: "dados", leitura }, [REF], new Date("2026-12-02T21:30:00Z"));
    expect(noite?.arte).toMatch(/^risco-noite-/);
  });

  it("vários tamanhos na mesma vez usam a mesma arte", async () => {
    const r = await prepararWidgets({ tipo: "dados", leitura }, [REF, { largura: 200, altura: 90, escalaDaFonte: 1 }], new Date("2026-12-02T17:00:00Z"));
    expect(r[0]?.arte).toBe(r[1]?.arte);
    expect(r[1]?.largura).toBe(200);
  });

  it("estados de sistema não sorteiam nada", async () => {
    const [l] = await prepararWidgets({ tipo: "semSessao" }, [REF]);
    expect(l?.arte).toBe("neutra");
    expect(await AsyncStorage.getItem("lifelogs.widget.sorteio")).toBeNull();
  });
});
