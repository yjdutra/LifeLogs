import { instanteNoFuso } from "@/lib/relogio";

import { periodoDe, proximaVirada } from "../periodo";

const min = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

describe("periodoDe: viradas 05:00, 12:00, 18:00 e 00:00", () => {
  it.each([
    ["00:00", "madrugada"],
    ["04:59", "madrugada"],
    ["05:00", "manha"],
    ["11:59", "manha"],
    ["12:00", "tarde"],
    ["17:59", "tarde"],
    ["18:00", "noite"],
    ["23:59", "noite"],
  ])("%s → %s", (hora, periodo) => {
    expect(periodoDe(min(hora))).toBe(periodo);
  });
});

describe("período no fuso do usuário, não no do aparelho", () => {
  // 2026-12-02 08:00 UTC
  const instante = new Date("2026-12-02T08:00:00Z");
  it.each([
    ["America/Sao_Paulo", "2026-12-02", "manha"], // 05:00 em ponto
    ["UTC", "2026-12-02", "manha"], // 08:00
    ["Asia/Tokyo", "2026-12-02", "tarde"], // 17:00
    ["Asia/Kolkata", "2026-12-02", "tarde"], // 13:30
    ["America/Los_Angeles", "2026-12-02", "madrugada"], // 00:00 em ponto: o dia já virou
    ["Pacific/Honolulu", "2026-12-01", "noite"], // 22:00 do dia anterior
  ])("%s", (fuso, data, periodo) => {
    const agora = instanteNoFuso(instante, fuso);
    expect(agora.data).toBe(data);
    expect(periodoDe(agora.minutos)).toBe(periodo);
  });

  it("um minuto antes da virada ainda é o período anterior (São Paulo 04:59)", () => {
    const agora = instanteNoFuso(new Date("2026-12-02T07:59:00Z"), "America/Sao_Paulo");
    expect(periodoDe(agora.minutos)).toBe("madrugada");
  });
});

describe("proximaVirada (alarme do widget)", () => {
  const fuso = "America/Sao_Paulo"; // UTC-3, sem horário de verão

  it.each([
    ["2026-12-02T07:59:30Z", "2026-12-02T08:00:00.000Z"], // 04:59:30 → 05:00
    ["2026-12-02T08:00:00Z", "2026-12-02T15:00:00.000Z"], // 05:00 → 12:00
    ["2026-12-02T14:10:00Z", "2026-12-02T15:00:00.000Z"], // 11:10 → 12:00
    ["2026-12-02T15:00:00Z", "2026-12-02T21:00:00.000Z"], // 12:00 → 18:00
    ["2026-12-02T21:00:00Z", "2026-12-03T03:00:00.000Z"], // 18:00 → 00:00 (troca o dia)
    ["2026-12-03T02:59:59Z", "2026-12-03T03:00:00.000Z"], // 23:59:59 → 00:00
    ["2026-12-03T03:00:00Z", "2026-12-03T08:00:00.000Z"], // 00:00 → 05:00
  ])("%s → %s", (agora, esperado) => {
    expect(proximaVirada(new Date(agora), fuso).toISOString()).toBe(esperado);
  });

  it("usa o fuso pedido (Tóquio, UTC+9)", () => {
    // 2026-12-02 10:30 em Tóquio → 12:00 de lá = 03:00 UTC
    expect(proximaVirada(new Date("2026-12-02T01:30:00Z"), "Asia/Tokyo").toISOString()).toBe("2026-12-02T03:00:00.000Z");
  });

  it("fuso com meia hora (Índia, UTC+5:30)", () => {
    // 17:59 em Calcutá → 18:00 = 12:30 UTC
    expect(proximaVirada(new Date("2026-12-02T12:29:00Z"), "Asia/Kolkata").toISOString()).toBe("2026-12-02T12:30:00.000Z");
  });
});
