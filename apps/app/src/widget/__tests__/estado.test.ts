import { descricaoParaLeitor, estadoDe, FRASES_NEUTRAS, type LeituraDaOfensiva, resolverExibicao } from "../estado";

const FUSO = "America/Sao_Paulo";
/** 2026-12-02 às `hh:mm` em São Paulo (UTC-3). */
const em = (hhmm: string, data = "2026-12-02") => new Date(`${data}T${hhmm}:00-03:00`);

const leitura = (p: Partial<LeituraDaOfensiva> = {}): LeituraDaOfensiva => ({
  data: "2026-12-02",
  fuso: FUSO,
  dias: 12,
  mantidaHoje: false,
  folgaHoje: false,
  lidoEm: em("14:00").getTime(),
  ...p,
});

describe("estadoDe (valores da API → estado, §2.4)", () => {
  it.each([
    [{ dias: 12, mantidaHoje: true, folgaHoje: false }, "ativa"],
    [{ dias: 1, mantidaHoje: true, folgaHoje: true }, "ativa"], // registrou na folga: mantida vence
    [{ dias: 12, mantidaHoje: false, folgaHoje: false }, "risco"],
    [{ dias: 1, mantidaHoje: false, folgaHoje: false }, "risco"],
    [{ dias: 12, mantidaHoje: false, folgaHoje: true }, "folga"],
    [{ dias: 0, mantidaHoje: false, folgaHoje: false }, "comecar"],
    [{ dias: 0, mantidaHoje: false, folgaHoje: true }, "comecar"], // nada a proteger
  ] as const)("%j → %s", (valores, estado) => {
    expect(estadoDe(valores)).toBe(estado);
  });
});

describe("resolverExibicao", () => {
  it("estados de sistema viram a arte neutra", () => {
    expect(resolverExibicao({ tipo: "carregando" }, em("10:00"), FUSO)).toEqual({ tipo: "neutra", frase: "Carregando…" });
    expect(resolverExibicao({ tipo: "semSessao" }, em("10:00"), FUSO)).toEqual({ tipo: "neutra", frase: "Entre no LifeLogs" });
    expect(resolverExibicao({ tipo: "erro", cache: null }, em("10:00"), FUSO)).toEqual({
      tipo: "neutra",
      frase: "Não deu para carregar",
    });
  });

  it("leitura de hoje: estado e período pelo relógio do fuso", () => {
    const e = resolverExibicao({ tipo: "dados", leitura: leitura() }, em("14:10"), FUSO);
    expect(e).toEqual({ tipo: "ofensiva", estado: "risco", periodo: "tarde", hoje: "2026-12-02", dias: 12, dadosDe: null });
  });

  it("madrugada: em risco ganha o período próprio (arte calma)", () => {
    const l = leitura({ data: "2026-12-03", lidoEm: em("00:05", "2026-12-03").getTime() });
    const e = resolverExibicao({ tipo: "dados", leitura: l }, em("00:05", "2026-12-03"), FUSO);
    expect(e).toMatchObject({ estado: "risco", periodo: "madrugada" });
  });

  it("o período vem do fuso da conta, mesmo que o aparelho esteja em outro", () => {
    // 2026-12-02 08:00 UTC: 05:00 em São Paulo, 17:00 em Tóquio
    const l = leitura({ fuso: "Asia/Tokyo", lidoEm: Date.parse("2026-12-02T08:00:00Z") });
    const e = resolverExibicao({ tipo: "dados", leitura: l }, new Date("2026-12-02T08:00:00Z"), FUSO);
    expect(e).toMatchObject({ periodo: "tarde", hoje: "2026-12-02" });
  });

  describe("sem conexão, com cache", () => {
    it("do dia, recente: os dados do cache, sem selo", () => {
      const e = resolverExibicao({ tipo: "erro", cache: leitura({ mantidaHoje: true }) }, em("14:20"), FUSO);
      expect(e).toMatchObject({ estado: "ativa", dadosDe: null });
    });

    it("do dia, com mais de 30 min: selo de dados antigos com a hora da leitura", () => {
      const e = resolverExibicao({ tipo: "erro", cache: leitura({ lidoEm: em("14:05").getTime() }) }, em("14:36"), FUSO);
      expect(e).toMatchObject({ estado: "risco", dadosDe: "14:05" });
    });

    it("exatamente 30 min ainda não é antigo", () => {
      const e = resolverExibicao({ tipo: "erro", cache: leitura({ lidoEm: em("14:05").getTime() }) }, em("14:35"), FUSO);
      expect(e).toMatchObject({ dadosDe: null });
    });

    it.each([
      ["mantida ontem", { mantidaHoje: true }],
      ["folga ontem", { folgaHoje: true }],
      ["em risco ontem", {}],
    ])("de ontem (%s) → em risco com o número do cache", (_, p) => {
      const cache = leitura({ data: "2026-12-01", lidoEm: em("22:00", "2026-12-01").getTime(), ...p });
      const e = resolverExibicao({ tipo: "erro", cache }, em("08:00"), FUSO);
      expect(e).toEqual({ tipo: "ofensiva", estado: "risco", periodo: "manha", hoje: "2026-12-02", dias: 12, dadosDe: "22:00" });
    });

    it("de ontem com 0 dias → começar", () => {
      const cache = leitura({ data: "2026-12-01", dias: 0 });
      expect(resolverExibicao({ tipo: "erro", cache }, em("08:00"), FUSO)).toMatchObject({ estado: "comecar", dias: 0 });
    });

    it("de ontem, logo depois da meia-noite: em risco calmo (madrugada)", () => {
      const cache = leitura({ data: "2026-12-01", mantidaHoje: true, lidoEm: em("23:50", "2026-12-01").getTime() });
      const e = resolverExibicao({ tipo: "erro", cache }, em("00:10"), FUSO);
      expect(e).toMatchObject({ estado: "risco", periodo: "madrugada", dadosDe: null });
    });

    it("mais antigo que ontem → neutra pedindo para abrir o app", () => {
      const cache = leitura({ data: "2026-11-30" });
      expect(resolverExibicao({ tipo: "erro", cache }, em("08:00"), FUSO)).toEqual({
        tipo: "neutra",
        frase: FRASES_NEUTRAS.antigo,
      });
    });
  });
});

describe("descricaoParaLeitor (contentDescription)", () => {
  const base = { tipo: "ofensiva" as const, periodo: "noite" as const, hoje: "2026-12-02", dias: 12, dadosDe: null };

  it("em risco, como no exemplo da especificação", () => {
    expect(descricaoParaLeitor({ ...base, estado: "risco" }, "Última chance!")).toBe(
      "Ofensiva de 12 dias, ainda não mantida hoje. Última chance! Toque para abrir o LifeLogs.",
    );
  });

  it("singular, folga e dados antigos", () => {
    expect(descricaoParaLeitor({ ...base, estado: "ativa", dias: 1 }, "Dia garantido!")).toBe(
      "Ofensiva de 1 dia, mantida hoje. Dia garantido! Toque para abrir o LifeLogs.",
    );
    expect(descricaoParaLeitor({ ...base, estado: "folga", dadosDe: "14:05" }, "Hoje é folga")).toBe(
      "Ofensiva de 12 dias, hoje é folga. Dados de 14:05. Toque para abrir o LifeLogs.",
    );
  });

  it("neutra", () => {
    expect(descricaoParaLeitor({ tipo: "neutra", frase: "Entre no LifeLogs" }, "Entre no LifeLogs")).toBe(
      "Entre no LifeLogs. Toque para abrir o LifeLogs.",
    );
    expect(descricaoParaLeitor({ tipo: "neutra", frase: "Carregando…" }, "Carregando…")).toBe(
      "Carregando… Toque para abrir o LifeLogs.",
    );
  });
});
