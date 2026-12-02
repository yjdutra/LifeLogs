import { regraParaApi } from "@/api/contrato";

import {
  atalhoDaRegra,
  erroDaRegra,
  personalizadoDaRegra,
  regraDoAtalho,
  regraPersonalizada,
  resumoDaRegra,
  rotulosDosAtalhos,
  semanaDoMesDe,
} from "../repeticao";

// Quarta, 2 de dezembro de 2026 (1ª quarta do mês).
const QUARTA = "2026-12-02";
const nunca = { tipo: "nunca" } as const;

describe("atalhos da folha Repetição", () => {
  it("cada atalho monta a regra do domínio ancorada na data do item", () => {
    expect(regraDoAtalho("nao", QUARTA)).toBeNull();
    expect(regraDoAtalho("diario", QUARTA)).toEqual({ frequencia: "diaria", intervalo: 1, fim: nunca });
    expect(regraDoAtalho("diasUteis", QUARTA)).toEqual({
      frequencia: "semanal",
      intervalo: 1,
      diasDaSemana: [1, 2, 3, 4, 5],
      fim: nunca,
    });
    expect(regraDoAtalho("semanal", QUARTA)).toEqual({ frequencia: "semanal", intervalo: 1, diasDaSemana: [3], fim: nunca });
    expect(regraDoAtalho("mensalDia", QUARTA)).toEqual({ frequencia: "mensalDia", intervalo: 1, diaDoMes: 2, fim: nunca });
    expect(regraDoAtalho("mensalSemana", QUARTA)).toEqual({
      frequencia: "mensalSemana",
      intervalo: 1,
      semanaDoMes: 1,
      diaDaSemana: 3,
      fim: nunca,
    });
    expect(regraDoAtalho("personalizado", QUARTA)).toBeNull();
  });

  it("os rótulos acompanham a data (dia da semana, dia do mês e ordinal)", () => {
    expect(rotulosDosAtalhos(QUARTA).map((r) => r.texto)).toEqual([
      "Não repete",
      "Diário",
      "Dias úteis",
      "Semanal na quarta",
      "Mensal no dia 2",
      "Mensal na 1ª quarta",
      "Personalizado",
    ]);
    // sábado 19/12 é o 3º sábado: masculino
    const sabado = rotulosDosAtalhos("2026-12-19").map((r) => r.texto);
    expect(sabado).toContain("Semanal no sábado");
    expect(sabado).toContain("Mensal no 3º sábado");
  });

  it("semana do mês: dias 1–7 são a 1ª, 29–31 a 5ª", () => {
    expect(semanaDoMesDe("2026-12-07")).toBe(1);
    expect(semanaDoMesDe("2026-12-08")).toBe(2);
    expect(semanaDoMesDe("2026-12-30")).toBe(5);
  });

  it("reconhece o atalho de uma regra (para marcar ao editar); o resto é personalizado", () => {
    for (const a of ["diario", "diasUteis", "semanal", "mensalDia", "mensalSemana"] as const) {
      expect(atalhoDaRegra(regraDoAtalho(a, QUARTA), QUARTA)).toBe(a);
    }
    expect(atalhoDaRegra(null, QUARTA)).toBe("nao");
    expect(atalhoDaRegra({ frequencia: "diaria", intervalo: 2, fim: nunca }, QUARTA)).toBe("personalizado");
    expect(atalhoDaRegra({ frequencia: "diaria", intervalo: 1, fim: { tipo: "vezes", vezes: 3 } }, QUARTA)).toBe(
      "personalizado",
    );
    // semanal na quarta visto de uma quinta não é mais "Semanal na quinta"
    expect(atalhoDaRegra(regraDoAtalho("semanal", QUARTA), "2026-12-03")).toBe("personalizado");
  });
});

describe("personalizado", () => {
  it("a cada N dias / semanas (dias escolhidos) / meses (dia N ou Nª semana), com término", () => {
    const base = { intervalo: 2, diasDaSemana: [5, 1, 3, 1], mensal: "dia" as const, fim: nunca };
    expect(regraPersonalizada({ ...base, unidade: "dias" }, QUARTA)).toEqual({
      frequencia: "diaria",
      intervalo: 2,
      fim: nunca,
    });
    expect(regraPersonalizada({ ...base, unidade: "semanas" }, QUARTA)).toEqual({
      frequencia: "semanal",
      intervalo: 2,
      diasDaSemana: [1, 3, 5],
      fim: nunca,
    });
    expect(regraPersonalizada({ ...base, unidade: "meses", fim: { tipo: "ate", data: "2027-03-31" } }, QUARTA)).toEqual({
      frequencia: "mensalDia",
      intervalo: 2,
      diaDoMes: 2,
      fim: { tipo: "ate", data: "2027-03-31" },
    });
    expect(
      regraPersonalizada({ ...base, unidade: "meses", mensal: "semana", fim: { tipo: "vezes", vezes: 6 } }, QUARTA),
    ).toEqual({ frequencia: "mensalSemana", intervalo: 2, semanaDoMes: 1, diaDaSemana: 3, fim: { tipo: "vezes", vezes: 6 } });
  });

  it("semanas sem nenhum dia caem no dia da data; intervalo fica entre 1 e 99", () => {
    const r = regraPersonalizada(
      { intervalo: 0, unidade: "semanas", diasDaSemana: [], mensal: "dia", fim: nunca },
      QUARTA,
    );
    expect(r).toEqual({ frequencia: "semanal", intervalo: 1, diasDaSemana: [3], fim: nunca });
  });

  it("abrir o personalizado a partir de uma regra reproduz a mesma regra", () => {
    const regras = [
      regraDoAtalho("diasUteis", QUARTA),
      regraDoAtalho("mensalSemana", QUARTA),
      { frequencia: "diaria" as const, intervalo: 3, fim: { tipo: "vezes" as const, vezes: 4 } },
    ];
    for (const r of regras) expect(regraPersonalizada(personalizadoDaRegra(r, QUARTA), QUARTA)).toEqual(r);
  });
});

describe("resumo legível", () => {
  it.each([
    [null, "Não repete"],
    [{ frequencia: "diaria", intervalo: 1, fim: nunca }, "Todo dia"],
    [{ frequencia: "diaria", intervalo: 3, fim: nunca }, "A cada 3 dias"],
    [{ frequencia: "semanal", intervalo: 1, diasDaSemana: [1, 3, 5], fim: { tipo: "ate", data: "2027-03-31" } }, "Toda seg, qua e sex, até 31 de mar."],
    [{ frequencia: "semanal", intervalo: 1, diasDaSemana: [3], fim: nunca }, "Toda quarta"],
    [{ frequencia: "semanal", intervalo: 1, diasDaSemana: [0], fim: nunca }, "Todo domingo"],
    [{ frequencia: "semanal", intervalo: 1, diasDaSemana: [1, 2, 3, 4, 5], fim: nunca }, "Dias úteis (seg a sex)"],
    [{ frequencia: "semanal", intervalo: 2, diasDaSemana: [1, 4], fim: nunca }, "A cada 2 semanas: seg e qui"],
    [{ frequencia: "mensalDia", intervalo: 1, diaDoMes: 2, fim: { tipo: "vezes", vezes: 10 } }, "Todo mês no dia 2, 10 vezes"],
    [{ frequencia: "mensalSemana", intervalo: 1, semanaDoMes: 1, diaDaSemana: 3, fim: nunca }, "Todo mês na 1ª quarta"],
    [{ frequencia: "mensalSemana", intervalo: 3, semanaDoMes: -1, diaDaSemana: 5, fim: nunca }, "A cada 3 meses na última sexta"],
  ] as const)("%j → %s", (regra, texto) => {
    expect(resumoDaRegra(regra as Parameters<typeof resumoDaRegra>[0])).toBe(texto);
  });
});

describe("validação e contrato", () => {
  it("término antes do início e N vezes fora de 1–999 são recusados", () => {
    expect(erroDaRegra({ frequencia: "diaria", intervalo: 1, fim: { tipo: "ate", data: "2026-12-01" } }, QUARTA)).toBe(
      "O fim da repetição é antes do início",
    );
    expect(erroDaRegra({ frequencia: "diaria", intervalo: 1, fim: { tipo: "vezes", vezes: 0 } }, QUARTA)).toMatch(/Entre 1/);
    expect(erroDaRegra(regraDoAtalho("diario", QUARTA), QUARTA)).toBeNull();
  });

  it("a regra vai para a API em inglês", () => {
    expect(regraParaApi(regraDoAtalho("mensalSemana", QUARTA)!)).toEqual({
      frequency: "monthlyWeek",
      interval: 1,
      weekOfMonth: 1,
      weekday: 3,
      end: { type: "never" },
    });
    expect(regraParaApi({ frequencia: "semanal", intervalo: 1, diasDaSemana: [1, 3], fim: { tipo: "vezes", vezes: 5 } })).toEqual({
      frequency: "weekly",
      interval: 1,
      weekdays: [1, 3],
      end: { type: "count", count: 5 },
    });
  });
});
