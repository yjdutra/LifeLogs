import { gradeDoMes } from "@/lib/datas";

import { montarCalendarioMes, pontoDoDia } from "../calendarioMes";

const primeiraEUltima = (mes: string) => {
  const g = gradeDoMes(mes);
  return [g[0]?.[0], g.at(-1)?.[6], g.length] as const;
};

describe("gradeDoMes (semana na segunda)", () => {
  it("toda linha tem 7 dias seguidos, de segunda a domingo", () => {
    for (const mes of ["2026-02", "2026-03", "2026-06", "2026-08", "2026-12", "2028-02"]) {
      const datas = gradeDoMes(mes).flat();
      expect(datas.length % 7).toBe(0);
      for (let i = 1; i < datas.length; i++) {
        expect(Date.parse(datas[i]!) - Date.parse(datas[i - 1]!)).toBe(86_400_000);
      }
    }
  });

  it("mês que começa no domingo: o dia 1 fica na última coluna e a linha vem do mês anterior", () => {
    // março de 2026 começa num domingo e tem 31 dias: 6 linhas
    const g = gradeDoMes("2026-03");
    expect(g[0]).toEqual([
      "2026-02-23",
      "2026-02-24",
      "2026-02-25",
      "2026-02-26",
      "2026-02-27",
      "2026-02-28",
      "2026-03-01",
    ]);
    expect(primeiraEUltima("2026-03")).toEqual(["2026-02-23", "2026-04-05", 6]);
  });

  it("mês que começa na segunda não puxa dias do mês anterior", () => {
    // junho de 2026: segunda, 30 dias, 5 linhas
    expect(primeiraEUltima("2026-06")).toEqual(["2026-06-01", "2026-07-05", 5]);
  });

  it("fevereiro bissexto inclui o dia 29", () => {
    // fevereiro de 2028 começa numa terça
    const datas = gradeDoMes("2028-02").flat();
    expect(datas).toContain("2028-02-29");
    expect(primeiraEUltima("2028-02")).toEqual(["2028-01-31", "2028-03-05", 5]);
  });

  it("dá 6 linhas quando o mês transborda (agosto de 2026 começa no sábado)", () => {
    expect(primeiraEUltima("2026-08")).toEqual(["2026-07-27", "2026-09-06", 6]);
  });

  it("fevereiro de 28 dias começando na segunda cabe em 4 linhas", () => {
    expect(primeiraEUltima("2027-02")).toEqual(["2027-02-01", "2027-02-28", 4]);
  });

  it("atravessa a virada do ano", () => {
    expect(primeiraEUltima("2026-12")).toEqual(["2026-11-30", "2027-01-03", 5]);
    expect(primeiraEUltima("2027-01")).toEqual(["2026-12-28", "2027-01-31", 5]);
  });
});

describe("pontoDoDia", () => {
  const hoje = "2026-12-02";

  it("no passado, mostra o pior status que veio do domínio", () => {
    expect(pontoDoDia("2026-12-01", hoje, "faltou")).toBe("faltou");
    expect(pontoDoDia("2026-11-30", hoje, "semRegistro")).toBe("semRegistro");
    expect(pontoDoDia("2026-11-29", hoje, "feito")).toBe("feito");
  });

  it("em hoje e no futuro, ponto neutro se há itens", () => {
    expect(pontoDoDia(hoje, hoje, "faltou")).toBe("neutro");
    expect(pontoDoDia(hoje, hoje, "temItens")).toBe("neutro");
    expect(pontoDoDia("2026-12-10", hoje, "feito")).toBe("neutro");
  });

  it("sem itens, sem ponto", () => {
    expect(pontoDoDia("2026-12-01", hoje, undefined)).toBeNull();
    expect(pontoDoDia("2026-12-10", hoje, undefined)).toBeNull();
  });
});

describe("montarCalendarioMes", () => {
  const semanas = montarCalendarioMes("2026-12", "2026-12-05", "2026-12-02", {
    "2026-11-30": "faltou",
    "2026-12-01": "feito",
    "2026-12-02": "temItens",
  });
  const celula = (data: string) => semanas.flat().find((c) => c.data === data);

  it("marca os dias dos meses vizinhos", () => {
    expect(celula("2026-11-30")).toMatchObject({ doMes: false, numero: 30, ponto: "faltou" });
    expect(celula("2027-01-03")).toMatchObject({ doMes: false, numero: 3, ponto: null });
    expect(celula("2026-12-31")).toMatchObject({ doMes: true });
  });

  it("separa hoje do selecionado", () => {
    expect(celula("2026-12-02")).toMatchObject({ ehHoje: true, selecionado: false, ponto: "neutro" });
    expect(celula("2026-12-05")).toMatchObject({ ehHoje: false, selecionado: true });
    expect(semanas.flat().filter((c) => c.selecionado)).toHaveLength(1);
  });
});
