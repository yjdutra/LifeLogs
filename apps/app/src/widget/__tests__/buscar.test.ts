import type { TodayResponse } from "@lifelogs/shared";

import { ErroDaApi } from "@/api/erros";

import { buscarSituacao, leituraDaApi } from "../buscar";
import { type LeituraDaOfensiva, resolverExibicao } from "../estado";

/** Só o que o widget lê de `GET /today`. */
function hoje(p: { dias?: number; kept?: boolean; rest?: boolean; date?: string; tz?: string } = {}): TodayResponse {
  return {
    date: p.date ?? "2026-12-02",
    timezone: p.tz ?? "America/Sao_Paulo",
    now: "2026-12-02T17:00:00.000Z",
    items: [],
    habits: [],
    summary: {
      progress: 0,
      activeHabits: 2,
      habitsKept: 0,
      habitsMetGoal: 0,
      restDay: p.rest ?? false,
      streak: { days: p.dias ?? 12, keptToday: p.kept ?? false, atRisk: !(p.kept ?? false) && !(p.rest ?? false) },
      metGoalToday: false,
      yesterday: { date: "2026-12-01", pendingCheckIns: 0, missed: 0 },
    },
  };
}

const CACHE: LeituraDaOfensiva = {
  data: "2026-12-02",
  fuso: "America/Sao_Paulo",
  dias: 7,
  mantidaHoje: true,
  folgaHoje: false,
  lidoEm: 1,
};

describe("leituraDaApi (GET /today → leitura)", () => {
  it("ofensiva geral, folga e fuso da conta", () => {
    expect(leituraDaApi(hoje({ dias: 12, kept: false, rest: true, tz: "Asia/Tokyo" }), 99)).toEqual({
      data: "2026-12-02",
      fuso: "Asia/Tokyo",
      dias: 12,
      mantidaHoje: false,
      folgaHoje: true,
      lidoEm: 99,
    });
  });

  it.each([
    [{ dias: 12, kept: true }, "ativa"],
    [{ dias: 12, kept: false }, "risco"],
    [{ dias: 12, kept: false, rest: true }, "folga"],
    [{ dias: 0, kept: false }, "comecar"],
  ] as const)("dados %j → %s", (p, estado) => {
    const agora = new Date("2026-12-02T17:00:00Z"); // 14:00 em São Paulo
    const e = resolverExibicao({ tipo: "dados", leitura: leituraDaApi(hoje(p), agora.getTime()) }, agora, "UTC");
    expect(e).toMatchObject({ tipo: "ofensiva", estado, periodo: "tarde", dias: p.dias });
  });
});

describe("buscarSituacao", () => {
  const ok = { temSessao: async () => true, buscarHoje: async () => hoje(), agora: () => 5 };

  it("com sessão e API no ar: dados frescos", async () => {
    await expect(buscarSituacao(CACHE, ok)).resolves.toEqual({ tipo: "dados", leitura: leituraDaApi(hoje(), 5) });
  });

  it("sem refresh guardado: pede para entrar, sem chamar a API", async () => {
    const buscarHoje = jest.fn();
    await expect(buscarSituacao(CACHE, { temSessao: async () => false, buscarHoje })).resolves.toEqual({ tipo: "semSessao" });
    expect(buscarHoje).not.toHaveBeenCalled();
  });

  it("refresh recusado (401 vira erro de sessão no cliente): pede para entrar, sem lançar", async () => {
    const buscarHoje = async () => {
      throw new ErroDaApi("sessao", { status: 401, code: "UNAUTHORIZED" });
    };
    await expect(buscarSituacao(CACHE, { ...ok, buscarHoje })).resolves.toEqual({ tipo: "semSessao" });
  });

  it.each([
    ["sem conexão", new ErroDaApi("rede")],
    ["tempo esgotado", new ErroDaApi("tempo")],
    ["erro 500", new ErroDaApi("http", { status: 500 })],
    ["erro qualquer", new Error("x")],
  ])("%s: usa o cache", async (_, erro) => {
    const buscarHoje = async () => {
      throw erro;
    };
    await expect(buscarSituacao(CACHE, { ...ok, buscarHoje })).resolves.toEqual({ tipo: "erro", cache: CACHE });
    await expect(buscarSituacao(null, { ...ok, buscarHoje })).resolves.toEqual({ tipo: "erro", cache: null });
  });

  it("falha ao ler o secure-store não derruba: vira erro com cache", async () => {
    const temSessao = async () => {
      throw new Error("keystore");
    };
    await expect(buscarSituacao(CACHE, { ...ok, temSessao })).resolves.toEqual({ tipo: "erro", cache: CACHE });
  });
});
