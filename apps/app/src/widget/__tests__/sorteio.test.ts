import { type ArteId, poolDe } from "../catalogo";
import { chaveDoSorteio, type MapaDeSorteio, podarSorteio, sortearArte } from "../sorteio";

const HOJE = "2026-12-02";
const ONTEM = "2026-12-01";

/** Gerador fixo: devolve os valores em ordem. */
const sequencia = (...v: number[]) => {
  let i = 0;
  return () => v[i++ % v.length] as number;
};

describe("sorteio da arte (§2.9)", () => {
  it("chave = data|estado|período", () => {
    expect(chaveDoSorteio(HOJE, "risco", "tarde")).toBe("2026-12-02|risco|tarde");
  });

  it("estável dentro do período: a chave guardada não sorteia de novo", () => {
    const primeiro = sortearArte({}, HOJE, "risco", "tarde", () => 0.99);
    for (const r of [0, 0.4, 0.99]) {
      const de_novo = sortearArte(primeiro.mapa, HOJE, "risco", "tarde", () => r);
      expect(de_novo.arte).toBe(primeiro.arte);
      expect(de_novo.mapa).toEqual(primeiro.mapa);
    }
  });

  it("troca de estado sorteia de novo; voltar ao estado reaproveita a arte dele (desfazer)", () => {
    const risco = sortearArte({}, HOJE, "risco", "tarde", () => 0);
    const ativa = sortearArte(risco.mapa, HOJE, "ativa", "tarde", () => 0.5);
    expect(poolDe("ativa", "tarde")).toContain(ativa.arte);
    const volta = sortearArte(ativa.mapa, HOJE, "risco", "tarde", () => 0.99);
    expect(volta.arte).toBe(risco.arte);
  });

  it("não repete a arte de ontem no mesmo período (de qualquer estado)", () => {
    const pool = poolDe("risco", "noite");
    const ontem: MapaDeSorteio = { [chaveDoSorteio(ONTEM, "risco", "noite")]: pool[0] as ArteId };
    for (const r of [0, 0.34, 0.5, 0.99]) {
      const { arte } = sortearArte(ontem, HOJE, "risco", "noite", () => r);
      expect(arte).not.toBe(pool[0]);
      expect(pool).toContain(arte);
    }
  });

  it("artes de ontem em outro período não contam", () => {
    const pool = poolDe("risco", "noite");
    const ontem: MapaDeSorteio = { [chaveDoSorteio(ONTEM, "risco", "tarde")]: pool[0] as ArteId };
    expect(sortearArte(ontem, HOJE, "risco", "noite", () => 0).arte).toBe(pool[0]);
  });

  it("folga usa o pool de ativa e também evita a arte de ativa de ontem", () => {
    const pool = poolDe("ativa", "manha");
    expect(poolDe("folga", "manha")).toEqual(pool);
    const ontem: MapaDeSorteio = { [chaveDoSorteio(ONTEM, "ativa", "manha")]: pool[0] as ArteId };
    expect(sortearArte(ontem, HOJE, "folga", "manha", () => 0).arte).toBe(pool[1]);
  });

  it("sobrando 1 candidato, é ele; se ontem usou o pool inteiro, sorteia no pool inteiro", () => {
    const pool = poolDe("ativa", "noite");
    const ontem: MapaDeSorteio = {
      [chaveDoSorteio(ONTEM, "ativa", "noite")]: pool[0] as ArteId,
      [chaveDoSorteio(ONTEM, "folga", "noite")]: pool[1] as ArteId,
    };
    for (const r of [0, 0.5, 0.99]) expect(sortearArte(ontem, HOJE, "ativa", "noite", () => r).arte).toBe(pool[2]);
    // qualquer estado conta: a de risco de ontem fecha o pool de ativa
    const tudo: MapaDeSorteio = { ...ontem, [chaveDoSorteio(ONTEM, "risco", "noite")]: pool[2] as ArteId };
    expect(sortearArte(tudo, HOJE, "ativa", "noite", () => 0).arte).toBe(pool[0]);
    expect(sortearArte(tudo, HOJE, "ativa", "noite", () => 0.99).arte).toBe(pool[2]);
  });

  it.each([
    ["comecar", "manha", "comecar-manha"],
    ["comecar", "madrugada", "comecar-noite"],
    ["risco", "madrugada", "risco-madrugada"],
  ] as const)("pool de 1 (%s, %s) repete sem erro", (estado, periodo, esperada) => {
    const ontem: MapaDeSorteio = { [chaveDoSorteio(ONTEM, estado, periodo)]: esperada };
    expect(sortearArte(ontem, HOJE, estado, periodo, () => 0.7).arte).toBe(esperada);
  });

  it("madrugada: ativa, começar e folga usam o pool da noite", () => {
    expect(poolDe("ativa", "madrugada")).toEqual(poolDe("ativa", "noite"));
    expect(poolDe("folga", "madrugada")).toEqual(poolDe("ativa", "noite"));
    expect(poolDe("comecar", "madrugada")).toEqual(poolDe("comecar", "noite"));
    expect(poolDe("risco", "madrugada")).toEqual(["risco-madrugada"]);
  });

  it("guarda só hoje e ontem", () => {
    const mapa: MapaDeSorteio = {
      "2026-11-30|risco|tarde": "risco-tarde-01",
      [chaveDoSorteio(ONTEM, "risco", "tarde")]: "risco-tarde-02",
      [chaveDoSorteio(HOJE, "ativa", "tarde")]: "ativa-tarde-01",
    };
    expect(Object.keys(podarSorteio(mapa, HOJE)).sort()).toEqual([
      "2026-12-01|risco|tarde",
      "2026-12-02|ativa|tarde",
    ]);
    const { mapa: novo } = sortearArte(mapa, HOJE, "risco", "noite", () => 0);
    expect(Object.keys(novo)).not.toContain("2026-11-30|risco|tarde");
  });

  it("arte guardada que saiu do pool (catálogo novo) é sorteada de novo", () => {
    const mapa: MapaDeSorteio = { [chaveDoSorteio(HOJE, "risco", "tarde")]: "ativa-manha-01" };
    expect(poolDe("risco", "tarde")).toContain(sortearArte(mapa, HOJE, "risco", "tarde", () => 0).arte);
  });

  it("sorteio uniforme entre os candidatos", () => {
    const pool = poolDe("risco", "manha");
    const contagem = new Map<string, number>();
    const passos = 300;
    for (let i = 0; i < passos; i++) {
      const { arte } = sortearArte({}, HOJE, "risco", "manha", sequencia((i + 0.5) / passos));
      contagem.set(arte, (contagem.get(arte) ?? 0) + 1);
    }
    expect([...contagem.keys()].sort()).toEqual([...pool].sort());
    for (const n of contagem.values()) expect(n).toBe(passos / pool.length);
  });
});
