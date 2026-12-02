import { describe, expect, it } from "vitest";
import {
  dataLocal,
  diaDaSemana,
  diasEntre,
  diasNoMes,
  ehDataCivil,
  ehFusoValido,
  formatarHora,
  instanteLocal,
  minutosLocais,
  segundaDaSemana,
  somarDias,
} from "../../src/dominio/datas/index.js";

const NY = "America/New_York";
const SP = "America/Sao_Paulo";

describe("dias civis", () => {
  it("valida formato e existência", () => {
    expect(ehDataCivil("2026-12-02")).toBe(true);
    expect(ehDataCivil("2028-02-29")).toBe(true);
    expect(ehDataCivil("2027-02-29")).toBe(false);
    expect(ehDataCivil("2026-13-01")).toBe(false);
    expect(ehDataCivil("2026-1-01")).toBe(false);
  });

  it("soma dias atravessando mês e ano", () => {
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDias("2027-03-01", -1)).toBe("2027-02-28");
    expect(diasEntre("2026-12-02", "2027-01-01")).toBe(30);
  });

  it("dia da semana (0 = domingo) e semana de segunda a domingo", () => {
    expect(diaDaSemana("2026-12-02")).toBe(3);
    expect(diaDaSemana("1969-12-28")).toBe(0);
    expect(segundaDaSemana("2026-12-02")).toBe("2026-11-30");
    expect(segundaDaSemana("2026-12-06")).toBe("2026-11-30"); // domingo fecha a semana
    expect(segundaDaSemana("2026-11-30")).toBe("2026-11-30");
  });

  it("dias no mês", () => {
    expect(diasNoMes(2027, 2)).toBe(28);
    expect(diasNoMes(2028, 2)).toBe(29);
    expect(diasNoMes(2026, 12)).toBe(31);
  });
});

describe("fuso", () => {
  it("São Paulo, sem horário de verão: 08:00 = 11:00Z", () => {
    expect(instanteLocal("2026-12-02", 8 * 60, SP).toISOString()).toBe("2026-12-02T11:00:00.000Z");
  });

  it("Nova York: o deslocamento muda com o horário de verão", () => {
    expect(instanteLocal("2026-03-07", 8 * 60, NY).toISOString()).toBe("2026-03-07T13:00:00.000Z");
    expect(instanteLocal("2026-03-09", 8 * 60, NY).toISOString()).toBe("2026-03-09T12:00:00.000Z");
  });

  it("hora que não existe (pulo das 02:00) avança: 02:30 vira 03:30 EDT", () => {
    const t = instanteLocal("2026-03-08", 2 * 60 + 30, NY);
    expect(t.toISOString()).toBe("2026-03-08T07:30:00.000Z");
    expect(minutosLocais(t, NY)).toBe(3 * 60 + 30);
  });

  it("hora repetida (volta das 02:00) fica com a primeira", () => {
    const t = instanteLocal("2026-11-01", 60 + 30, NY);
    expect(t.toISOString()).toBe("2026-11-01T05:30:00.000Z"); // 01:30 EDT
  });

  it("minutos além de 24 h caem no dia seguinte", () => {
    expect(instanteLocal("2026-12-02", 25 * 60, SP).toISOString()).toBe("2026-12-03T04:00:00.000Z");
  });

  it("instante → dia e hora locais", () => {
    const t = new Date("2026-12-03T02:30:00.000Z");
    expect(dataLocal(t, SP)).toBe("2026-12-02");
    expect(minutosLocais(t, SP)).toBe(23 * 60 + 30);
    expect(dataLocal(t, "UTC")).toBe("2026-12-03");
  });

  it("valida fuso e formata hora", () => {
    expect(ehFusoValido(NY)).toBe(true);
    expect(ehFusoValido("Lua/Base_Alfa")).toBe(false);
    expect(formatarHora(8 * 60 + 5)).toBe("08:05");
  });

  it("rejeita minutos negativos ou quebrados", () => {
    expect(() => instanteLocal("2026-12-02", -1, SP)).toThrow(RangeError);
    expect(() => instanteLocal("2026-12-02", 1.5, SP)).toThrow(RangeError);
  });
});
