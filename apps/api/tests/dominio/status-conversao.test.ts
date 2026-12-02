import { describe, expect, it } from "vitest";
import {
  expandirOcorrencias,
  planejarConversao,
  statusDaOcorrencia,
  validarRegistro,
} from "../../src/dominio/agenda/index.js";
import { ErroDeDominio } from "../../src/lib/erros.js";
import { excecao, item } from "./apoio.js";

const hoje = "2026-12-02";

describe("status por ocorrência", () => {
  const atividade = { tipo: "atividade" as const, ultimoDia: "2026-12-01" };
  const evento = { tipo: "evento" as const, ultimoDia: "2026-12-01" };

  it("atividade: concluída, faltou (dia passado) ou pendente (hoje e futuro)", () => {
    expect(statusDaOcorrencia(atividade, { resultado: "concluida" }, hoje)).toBe("concluida");
    expect(statusDaOcorrencia(atividade, null, hoje)).toBe("faltou");
    expect(statusDaOcorrencia({ ...atividade, ultimoDia: hoje }, null, hoje)).toBe("pendente");
    expect(statusDaOcorrencia({ ...atividade, ultimoDia: "2026-12-09" }, null, hoje)).toBe("pendente");
  });

  it("evento: fui, não fui, sem registro ou pendente", () => {
    expect(statusDaOcorrencia(evento, { resultado: "fui" }, hoje)).toBe("fui");
    expect(statusDaOcorrencia(evento, { resultado: "naoFui" }, hoje)).toBe("naoFui");
    expect(statusDaOcorrencia(evento, null, hoje)).toBe("semRegistro");
    expect(statusDaOcorrencia({ ...evento, ultimoDia: hoje }, null, hoje)).toBe("pendente");
  });

  it("evento que atravessa a meia-noite só fica para trás quando o último dia passa", () => {
    const [o] = expandirOcorrencias(
      item({ data: "2026-12-01", horaInicio: 23 * 60, duracaoMinutos: 120 }),
      [],
      "2026-12-01",
      "2026-12-01",
      "America/Sao_Paulo",
    );
    expect(o && statusDaOcorrencia(o, null, hoje)).toBe("pendente");
    expect(o && statusDaOcorrencia(o, null, "2026-12-03")).toBe("semRegistro");
  });

  it("cada tipo aceita só o seu resultado, e nada de dia futuro", () => {
    expect(() => validarRegistro({ tipo: "atividade", data: hoje }, "concluida", hoje)).not.toThrow();
    expect(() => validarRegistro({ tipo: "evento", data: "2026-11-01" }, "naoFui", hoje)).not.toThrow();
    expect(() => validarRegistro({ tipo: "atividade", data: hoje }, "fui", hoje)).toThrow(ErroDeDominio);
    expect(() => validarRegistro({ tipo: "evento", data: hoje }, "concluida", hoje)).toThrow(ErroDeDominio);
    expect(() => validarRegistro({ tipo: "atividade", data: "2026-12-03" }, "concluida", hoje)).toThrow(
      /futuro/,
    );
  });
});

describe("converter evento ↔ atividade", () => {
  it("evento com hora → atividade com a mesma hora; fui vira concluída, não fui sai", () => {
    const serie = item({ recorrencia: { frequencia: "diaria", intervalo: 1, fim: { tipo: "nunca" } } });
    const plano = planejarConversao(
      serie,
      [excecao({ dataOriginal: "2026-12-03", movida: { data: "2026-12-03", horaInicio: 600, duracaoMinutos: 45 } })],
      [
        { dataOcorrencia: "2026-12-01", resultado: "fui" },
        { dataOcorrencia: "2026-12-02", resultado: "naoFui" },
      ],
      "atividade",
    );
    expect(plano.item).toMatchObject({
      id: "item-1",
      tipo: "atividade",
      horaInicio: 480,
      duracaoMinutos: null,
      recorrencia: serie.recorrencia,
    });
    expect(plano.excecoesAlteradas[0]?.movida).toEqual({ data: "2026-12-03", horaInicio: 600, duracaoMinutos: null });
    expect(plano.registros).toEqual([
      { dataOcorrencia: "2026-12-01", resultado: "concluida" },
      { dataOcorrencia: "2026-12-02", resultado: null },
    ]);
  });

  it("evento de dia inteiro de vários dias → atividade sem hora num dia só", () => {
    const plano = planejarConversao(
      item({ horaInicio: null, duracaoMinutos: null, duracaoDias: 3 }),
      [],
      [],
      "atividade",
    );
    expect(plano.item).toMatchObject({ horaInicio: null, duracaoMinutos: null, duracaoDias: 1 });
  });

  it("atividade → evento: com hora ganha a duração (padrão 60); sem hora vira dia inteiro", () => {
    const comHora = planejarConversao(
      item({ tipo: "atividade", duracaoMinutos: null }),
      [],
      [{ dataOcorrencia: "2026-12-01", resultado: "concluida" }],
      "evento",
    );
    expect(comHora.item).toMatchObject({ tipo: "evento", horaInicio: 480, duracaoMinutos: 60 });
    expect(comHora.registros).toEqual([{ dataOcorrencia: "2026-12-01", resultado: "fui" }]);

    const pedida = planejarConversao(item({ tipo: "atividade", duracaoMinutos: null }), [], [], "evento", {
      duracaoMinutos: 30,
    });
    expect(pedida.item.duracaoMinutos).toBe(30);

    const semHora = planejarConversao(item({ tipo: "atividade", horaInicio: null, duracaoMinutos: null }), [], [], "evento");
    expect(semHora.item).toMatchObject({ horaInicio: null, duracaoMinutos: null, duracaoDias: 1 });
  });

  it("recusa converter para o mesmo tipo", () => {
    expect(() => planejarConversao(item(), [], [], "evento")).toThrow(ErroDeDominio);
  });
});
