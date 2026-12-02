import { dadosDeExemplo as base } from "@/dados/exemplo";
import type { Dados, Habito } from "@/dados/tipos";

import { chaveDoToque, derivar, type EstadoLocal, type RegistroAvulsoLocal } from "../otimista";

/**
 * Casos de borda da atualização otimista (qa, 2026-12-02). Hoje no exemplo = quarta,
 * 2 de dezembro (índice 2 na semana que começa na segunda).
 */

const HOJE = 2;

const h = (d: Dados, id: string): Habito => {
  const x = d.habitos.find((y) => y.id === id);
  if (!x) throw new Error(id);
  return x;
};
const dezembro = (x: { historico: Dados["geral"]["historico"] }) => {
  const m = x.historico.find((y) => y.mes === "2026-12");
  if (!m) throw new Error("sem dezembro");
  return m;
};
/** Toques locais de hoje, por id do item (a chave real é item + dia). */
const local = (
  porItem: EstadoLocal["status"] = {},
  avulsos: RegistroAvulsoLocal[] = [],
): EstadoLocal => ({
  status: Object.fromEntries(Object.entries(porItem).map(([id, s]) => [chaveDoToque(id, base.hoje), s])),
  avulsos,
});

describe("desfazer depois de bater a meta", () => {
  it("volta pontos, semana, mês e ofensiva ao que o servidor mandou", () => {
    const batida = derivar(base, local({ "i-podcast": "concluida" }));
    expect(h(batida, "h-ingles").pontosHoje).toBe(4);
    expect(dezembro(h(batida, "h-ingles")).diasComMeta).toBe(dezembro(h(base, "h-ingles")).diasComMeta + 1);

    // desfazer = o status volta ao do servidor
    const desfeito = derivar(base, local({ "i-podcast": "pendente" }));
    for (const id of ["h-ingles", "h-saude"]) expect(h(desfeito, id)).toEqual(h(base, id));
    expect(desfeito.geral).toEqual(base.geral);
  });

  it("desmarcar o item que bateu a meta (já no servidor) tira a meta, mas mantém a ofensiva", () => {
    // Leitura: 4/3 no servidor; tirar "Ler 20 páginas" (3) deixa 1/3
    const d = derivar(base, local({ "i-leitura": "pendente" }));
    const l = h(d, "h-leitura");
    const b = h(base, "h-leitura");
    expect(l.pontosHoje).toBe(1);
    expect(l.semana.estados[HOJE]).toBe("ofensivaMantida");
    expect(l.semana.diasComMeta).toBe(b.semana.diasComMeta - 1);
    expect(dezembro(l).diasComMeta).toBe(dezembro(b).diasComMeta - 1);
    expect(dezembro(l).diasMantidos).toBe(dezembro(b).diasMantidos);
    expect(l.ofensiva).toEqual(b.ofensiva);
  });
});

describe("item com dois hábitos onde só um bate a meta", () => {
  it("mantém os dois níveis separados por hábito e no geral", () => {
    const d = derivar(base, local({ "i-podcast": "concluida" }));
    expect(h(d, "h-ingles").semana.estados[HOJE]).toBe("metaBatida");
    expect(h(d, "h-saude").semana.estados[HOJE]).toBe("ofensivaMantida");
    expect(h(d, "h-saude").semana.diasComMeta).toBe(h(base, "h-saude").semana.diasComMeta);
    // Saúde ainda não bateu: o geral fica só "mantida"
    expect(d.geral.semana.estados[HOJE]).toBe("ofensivaMantida");
    expect(d.geral.ofensiva).toEqual(base.geral.ofensiva);
  });

  it("quando todos os ativos batem a meta o geral vira meta, e desfazer um deles volta", () => {
    // Inglês 3+1, Saúde 0+2+3, Leitura 4/3; Carreira de folga não entra
    const todos = derivar(base, local({ "i-podcast": "concluida", "i-academia": "fui" }));
    expect(todos.geral.semana.estados[HOJE]).toBe("metaBatida");
    expect(todos.geral.semana.diasComMeta).toBe(base.geral.semana.diasComMeta + 1);
    expect(dezembro(todos.geral).diasComMeta).toBe(dezembro(base.geral).diasComMeta + 1);

    const semAcademia = derivar(base, local({ "i-podcast": "concluida" }));
    expect(semAcademia.geral.semana.estados[HOJE]).toBe("ofensivaMantida");
    expect(semAcademia.geral.semana.diasComMeta).toBe(base.geral.semana.diasComMeta);
  });

  it("'não fui' depois de 'fui' tira os pontos de todos os vínculos", () => {
    const d = derivar(base, local({ "i-academia": "naoFui" }));
    expect(h(d, "h-saude")).toEqual(h(base, "h-saude"));
  });
});

describe("hábito de folga hoje (fora dos dias ativos)", () => {
  // Ninguém fez nada hoje ainda: a ofensiva geral está em risco.
  const semNada: Dados = {
    ...base,
    itens: [],
    habitos: base.habitos.map((x) => ({ ...x, pontosHoje: 0, ofensiva: { ...x.ofensiva, mantidaHoje: false } })),
    geral: { ...base.geral, ofensiva: { ...base.geral.ofensiva, mantidaHoje: false } },
  };
  const avulsoCarreira = (id: string, nivel: "media" | "dificil", pontos: number): RegistroAvulsoLocal => ({
    id,
    data: base.hoje,
    habitoId: "h-carreira",
    nivel,
    pontos,
  });

  it("registro avulso soma na ofensiva do hábito, mas não mantém a geral (decisão 2026-12-02)", () => {
    const d = derivar(semNada, local({}, [avulsoCarreira("a", "media", 2)]));
    expect(h(d, "h-carreira").ofensiva).toMatchObject({ mantidaHoje: true, dias: 8 });
    expect(d.geral.ofensiva).toEqual(semNada.geral.ofensiva);
  });

  it("bater a meta na folga não conta no 'x de y dias com meta' da semana", () => {
    const d = derivar(base, local({}, [avulsoCarreira("a", "dificil", 3), avulsoCarreira("b", "media", 2)]));
    const c = h(d, "h-carreira");
    expect(c.semana.estados[HOJE]).toBe("metaBatida");
    expect(c.semana.diasComMeta).toBe(h(base, "h-carreira").semana.diasComMeta);
  });
});

describe("recorde acompanha a ofensiva (otimista)", () => {
  // Saúde: 4 dias, sem manter hoje, maior ofensiva 9. Com a maior em 4, concluir hoje faz 5 e passa.
  const noRecorde: Dados = {
    ...base,
    habitos: base.habitos.map((x) =>
      x.id === "h-saude" ? { ...x, recordes: { ...x.recordes, maiorOfensiva: 4 } } : x,
    ),
  };

  it("passar do recorde atualiza maiorOfensiva e acende o recorde; desfazer volta", () => {
    const d = derivar(noRecorde, local({ "i-alongamento": "concluida" }));
    expect(h(d, "h-saude").ofensiva).toMatchObject({ dias: 5, mantidaHoje: true, recorde: true });
    expect(h(d, "h-saude").recordes.maiorOfensiva).toBe(5);
    const desfeito = derivar(noRecorde, local({ "i-alongamento": "pendente" }));
    expect(h(desfeito, "h-saude")).toEqual(h(noRecorde, "h-saude"));
  });

  it("abaixo do recorde não mexe nele", () => {
    const d = derivar(base, local({ "i-alongamento": "concluida" }));
    expect(h(d, "h-saude").ofensiva.recorde).toBe(false);
    expect(h(d, "h-saude").recordes.maiorOfensiva).toBe(9);
  });

  it("desmanter a ofensiva que era recorde tira o selo, sem baixar a maior", () => {
    // Leitura: 16 dias = maior, recorde; sem nada hoje cai para 15
    const d = derivar(base, local({ "i-leitura": "pendente" }, []));
    expect(h(d, "h-leitura").ofensiva.mantidaHoje).toBe(true); // ainda tem 1 ponto de outro registro
    const semNada: Dados = {
      ...base,
      habitos: base.habitos.map((x) => (x.id === "h-leitura" ? { ...x, pontosHoje: 3 } : x)),
    };
    const zerado = derivar(semNada, local({ "i-leitura": "pendente" }));
    expect(h(zerado, "h-leitura").ofensiva).toMatchObject({ dias: 15, mantidaHoje: false, recorde: false });
    expect(h(zerado, "h-leitura").recordes.maiorOfensiva).toBe(16);
  });

  it("geral: passar do recorde geral também atualiza", () => {
    const semNada: Dados = {
      ...base,
      itens: [],
      habitos: base.habitos.map((x) => ({ ...x, pontosHoje: 0, bateuMeta: false, ofensiva: { ...x.ofensiva, mantidaHoje: false } })),
      geral: {
        ...base.geral,
        ofensiva: { dias: 34, mantidaHoje: false, recorde: false },
        recordes: { ...base.geral.recordes, maiorOfensiva: 34 },
      },
    };
    const d = derivar(semNada, local({}, [{ id: "a", data: base.hoje, habitoId: "h-ingles", nivel: "facil", pontos: 1 }]));
    expect(d.geral.ofensiva).toMatchObject({ dias: 35, mantidaHoje: true, recorde: true });
    expect(d.geral.recordes.maiorOfensiva).toBe(35);
  });
});

describe("toque por ocorrência (item + dia)", () => {
  it("toque de outro dia e avulso de outro dia não entram em hoje", () => {
    const ontem = "2026-12-01";
    const d = derivar(base, {
      status: { [chaveDoToque("i-podcast", ontem)]: "concluida" },
      avulsos: [{ id: "a", data: ontem, habitoId: "h-saude", nivel: "dificil", pontos: 3 }],
    });
    expect(d.itens.find((i) => i.id === "i-podcast")?.status).toBe("pendente");
    expect(h(d, "h-saude").pontosHoje).toBe(0);
  });
});

describe("duas ocorrências da mesma série no mesmo dia (revisão final do qa)", () => {
  // No domínio a ocorrência é itemId + dataOriginal. Se a de ontem foi movida ("esta")
  // para hoje, Hoje mostra duas ocorrências com o MESMO id. O app não tem dataOriginal
  // no Item, e `chaveDoToque(id, hoje)` junta as duas: tocar uma conclui as duas.
  const podcast = base.itens.find((i) => i.id === "i-podcast")!;
  const comMovida: Dados = { ...base, itens: [...base.itens, { ...podcast, titulo: "Podcast (de ontem)" }] };
  const pontosIngles = (d: Dados) => h(d, "h-ingles").pontosHoje;

  it("controle: com uma ocorrência só, o toque soma uma vez", () => {
    const d = derivar(base, local({ "i-podcast": "concluida" }));
    expect(pontosIngles(d) - pontosIngles(base)).toBe(podcast.vinculos.find((v) => v.habitoId === "h-ingles")!.pontos);
  });

  // Bug sem correção (médio, quando a API entrar): falta a data da ocorrência no Item.
  it.failing("tocar a movida de ontem não conclui a de hoje nem soma duas vezes", () => {
    const d = derivar(comMovida, local({ "i-podcast": "concluida" }));
    expect(d.itens.filter((i) => i.id === "i-podcast").map((i) => i.status).sort()).toEqual(["concluida", "pendente"]);
  });
});
