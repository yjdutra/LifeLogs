import { describe, expect, it } from "vitest";
import { planejarEdicao } from "../../src/dominio/agenda/index.js";
import { LimiteDeTentativas } from "../../src/dominio/conta/index.js";
import { somarDias } from "../../src/dominio/datas/index.js";
import {
  calendarioDoHabito,
  calendarioDoMes,
  ofensivaAtual,
  sequenciaAtual,
} from "../../src/dominio/habitos/index.js";
import { ErroDeDominio } from "../../src/lib/erros.js";
import { habitoDeTeste, item } from "./apoio.js";
import { aleatorio } from "./gerador.js";

/** Peças puras novas da etapa 2 (camada de banco e login usam estas). */
const hoje = "2026-12-02";

describe("sequenciaAtual", () => {
  it("dá início e fim da ofensiva atual, pulando dia de folga", () => {
    // Seg a sex ativos; 28 e 29/11 são sábado e domingo.
    const cal = calendarioDoHabito(
      habitoDeTeste({ "2026-11-27": 1, "2026-11-30": 1, "2026-12-01": 2 }, { diasAtivos: [1, 2, 3, 4, 5] }),
    );
    expect(sequenciaAtual(cal, hoje)).toEqual({ dias: 3, inicio: "2026-11-27", fim: "2026-12-01" });
    expect(sequenciaAtual(calendarioDoHabito(habitoDeTeste({})), hoje)).toBeNull();
  });

  it("conta sempre o mesmo que ofensivaAtual (sementes aleatórias)", () => {
    const g = aleatorio(2026);
    for (let n = 0; n < 200; n++) {
      const pontos: Record<string, number> = {};
      for (let d = 0; d < 40; d++) if (g.int(0, 2) > 0) pontos[somarDias(hoje, -d)] = g.int(1, 3);
      const dias = [0, 1, 2, 3, 4, 5, 6].filter(() => g.int(0, 3) > 0);
      const cal = calendarioDoHabito(habitoDeTeste(pontos, { diasAtivos: dias.length ? dias : [1], criadoEm: "2026-10-01" }));
      const s = sequenciaAtual(cal, hoje);
      expect(s?.dias ?? 0).toBe(ofensivaAtual(cal, hoje).dias);
      if (s) expect(cal.dia(s.inicio).manteve && cal.dia(s.fim).manteve).toBe(true);
    }
  });
});

describe("calendarioDoMes", () => {
  it("mês futuro: tudo 'future', contadores zerados, sem recorde", () => {
    const cal = calendarioDoHabito(habitoDeTeste({ "2026-12-01": 4 }));
    const r = calendarioDoMes(cal, "2027-01", hoje, null);
    expect(r.days).toHaveLength(31);
    expect(r.days.every((d) => d.state === "future" && d.points === null)).toBe(true);
    expect(r.counters).toEqual({ daysWithGoal: 0, daysKept: 0, recordDaysWithGoal: false, recordDaysKept: false });
  });
});

describe("planejarEdicao em item único", () => {
  it("pedido igual ao que já está gravado não grava nada", () => {
    const i = item({ data: hoje });
    expect(planejarEdicao(i, [], [], { escopo: "esta" }, { titulo: i.titulo, horaInicio: i.horaInicio }, hoje)).toEqual({
      acao: "nada",
    });
  });
});

describe("LimiteDeTentativas", () => {
  it("bloqueia na 'maximo'-ésima falha dentro da janela e libera quando a mais antiga sai", () => {
    const limite = new LimiteDeTentativas(3, 60_000);
    const t0 = new Date("2026-12-02T12:00:00Z");
    const em = (s: number) => new Date(t0.getTime() + s * 1000);
    limite.registrarFalha(["email:a"], em(0));
    limite.registrarFalha(["email:a"], em(10));
    limite.conferir(["email:a"], em(11));
    limite.registrarFalha(["email:a"], em(20));
    let erro: unknown;
    try {
      limite.conferir(["email:a", "ip:1"], em(21));
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(ErroDeDominio);
    expect((erro as ErroDeDominio).statusCode).toBe(429);
    expect((erro as ErroDeDominio).cabecalhos["retry-after"]).toBe("39");
    expect(() => limite.conferir(["email:a"], em(60))).not.toThrow();
    expect(() => limite.conferir(["email:b"], em(21))).not.toThrow();
  });
});
