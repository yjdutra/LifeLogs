import {
  datasDoMes,
  diaDaSemana,
  diasAtivosEmLetras,
  haQuanto,
  hora,
  indiceNaSemana,
  legendaCurta,
  legendaLonga,
  somarDias,
  somarMeses,
  tituloDoMes,
} from "../datas";

/**
 * As datas civis chegam prontas no fuso do usuário; aqui nada pode depender do fuso do
 * aparelho. A suíte também roda com TZ=Pacific/Kiritimati e TZ=America/Sao_Paulo.
 */
describe("datas civis", () => {
  it("semana começa na segunda (0) e termina no domingo (6)", () => {
    expect(indiceNaSemana("2026-11-30")).toBe(0); // segunda
    expect(indiceNaSemana("2026-12-02")).toBe(2); // quarta
    expect(indiceNaSemana("2026-12-06")).toBe(6); // domingo
    expect(diaDaSemana("2026-12-06")).toBe(0); // domínio: 0 = domingo
  });

  it("soma dias atravessando mês, ano e o horário de verão", () => {
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDias("2026-03-01", -1)).toBe("2026-02-28");
    expect(somarDias("2028-02-28", 1)).toBe("2028-02-29");
    // 2026-11-01 é início de horário de verão em alguns fusos; aqui não importa
    expect(somarDias("2026-10-31", 2)).toBe("2026-11-02");
  });

  it("soma meses para trás e para frente, inclusive na virada do ano", () => {
    expect(somarMeses("2026-01", -1)).toBe("2025-12");
    expect(somarMeses("2026-12", 1)).toBe("2027-01");
    expect(somarMeses("2026-12", -12)).toBe("2025-12");
    expect(somarMeses("2026-03", -15)).toBe("2024-12");
  });

  it("lista os dias do mês, com fevereiro bissexto", () => {
    expect(datasDoMes("2028-02")).toHaveLength(29);
    expect(datasDoMes("2026-02")).toHaveLength(28);
    expect(datasDoMes("2026-12").at(-1)).toBe("2026-12-31");
  });

  it("legendas em português", () => {
    expect(legendaCurta("2026-12-02")).toBe("qua, 2 de dez.");
    expect(legendaLonga("2026-12-02")).toBe("Quarta, 2 de dezembro");
    expect(tituloDoMes("2026-12")).toBe("Dezembro 2026");
  });

  it("horas e atraso", () => {
    expect(hora(0)).toBe("00:00");
    expect(hora(23 * 60 + 59)).toBe("23:59");
    expect(haQuanto(59)).toBe("há 59 min");
    expect(haQuanto(60)).toBe("há 1 h");
    expect(haQuanto(179)).toBe("há 2 h");
  });

  it("dias ativos do domínio (0 = domingo) em letras a partir da segunda", () => {
    expect(diasAtivosEmLetras([1, 2, 3, 4, 5])).toBe("S T Q Q S");
    expect(diasAtivosEmLetras([0, 1])).toBe("S D");
    expect(diasAtivosEmLetras([])).toBe("");
  });
});
