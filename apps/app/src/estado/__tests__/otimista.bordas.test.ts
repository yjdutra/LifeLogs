import { calendarioDeExemplo, dadosDeExemplo as base } from "@/dados/exemplo";
import type { CalendarioDeOfensiva, Dados, Habito } from "@/dados/tipos";

import {
  calendarioComHoje,
  chaveDaOcorrencia,
  derivar,
  type EstadoLocal,
  podar,
  type RegistroAvulsoLocal,
} from "../otimista";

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
/** Toques locais de hoje, por id do item (a chave real é a da ocorrência: item + data original). */
const local = (
  porItem: EstadoLocal["status"] = {},
  avulsos: RegistroAvulsoLocal[] = [],
): EstadoLocal => ({
  status: Object.fromEntries(Object.entries(porItem).map(([id, s]) => [chaveDaOcorrencia(id, base.hoje), s])),
  avulsos,
});
const calendario = (escopo: string): CalendarioDeOfensiva => {
  const c = calendarioDeExemplo(base.hoje, escopo, "2026-12");
  if (!c) throw new Error(escopo);
  return c;
};

describe("desfazer depois de bater a meta", () => {
  it("volta pontos, semana e ofensiva ao que o servidor mandou", () => {
    const batida = derivar(base, local({ "i-podcast": "concluida" }));
    expect(h(batida, "h-ingles").pontosHoje).toBe(4);
    expect(h(batida, "h-ingles").semana.diasComMeta).toBe(h(base, "h-ingles").semana.diasComMeta + 1);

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
    expect(todos.geral.resumo).toMatchObject({ comMeta: 3, ativos: 3 });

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

describe("recorde: o otimista só antecipa, o calendário do servidor confirma", () => {
  it("passar do recorde no calendário de hoje atualiza a maior ofensiva e acende o recorde", () => {
    // Saúde: 4 dias, sem manter hoje. Com a maior em 4, concluir hoje faz 5 e passa.
    const d = derivar(base, local({ "i-alongamento": "concluida" }));
    const saude = h(d, "h-saude");
    expect(saude.ofensiva).toMatchObject({ dias: 5, mantidaHoje: true });
    const cal = calendario("h-saude");
    const noRecorde = { ...cal, recordes: { ...cal.recordes, maiorOfensiva: 4 } };
    const c = calendarioComHoje(noRecorde, base.hoje, saude.ofensiva, saude.semana.estados[HOJE]);
    expect(c.ofensiva).toMatchObject({ dias: 5, mantidaHoje: true, recorde: true });
    expect(c.recordes.maiorOfensiva).toBe(5);
    expect(c.dias.find((x) => x.data === base.hoje)?.estado).toBe("ofensivaMantida");
    expect(c.diasMantidos).toBe(cal.diasMantidos + 1);
  });

  it("abaixo do recorde não mexe nele", () => {
    const d = derivar(base, local({ "i-alongamento": "concluida" }));
    const saude = h(d, "h-saude");
    const c = calendarioComHoje(calendario("h-saude"), base.hoje, saude.ofensiva, saude.semana.estados[HOJE]);
    expect(c.ofensiva.recorde).toBe(false);
    expect(c.recordes.maiorOfensiva).toBe(9);
  });

  it("desmanter a ofensiva que era recorde tira o selo, sem baixar a maior", () => {
    // Leitura: 16 dias = maior, recorde; sem nada hoje cai para 15
    const semNada: Dados = {
      ...base,
      habitos: base.habitos.map((x) => (x.id === "h-leitura" ? { ...x, pontosHoje: 3 } : x)),
    };
    const zerado = derivar(semNada, local({ "i-leitura": "pendente" }));
    const l = h(zerado, "h-leitura");
    expect(l.ofensiva).toMatchObject({ dias: 15, mantidaHoje: false, recorde: false });
    const c = calendarioComHoje(calendario("h-leitura"), base.hoje, l.ofensiva, l.semana.estados[HOJE]);
    expect(c.recordes.maiorOfensiva).toBe(16);
    expect(c.ofensiva.recorde).toBe(false);
  });

  it("sem toque, o calendário fica exatamente como o servidor mandou", () => {
    const cal = calendario("geral");
    const g = base.geral;
    expect(calendarioComHoje(cal, base.hoje, g.ofensiva, g.semana.estados[HOJE])).toBe(cal);
  });
});

describe("toque por ocorrência (item + data original)", () => {
  it("toque de outro dia e avulso de outro dia não entram em hoje", () => {
    const ontem = "2026-12-01";
    const d = derivar(base, {
      status: { [chaveDaOcorrencia("i-podcast", ontem)]: "concluida" },
      avulsos: [{ id: "a", data: ontem, habitoId: "h-saude", nivel: "dificil", pontos: 3 }],
    });
    expect(d.itens.find((i) => i.id === "i-podcast")?.status).toBe("pendente");
    expect(h(d, "h-saude").pontosHoje).toBe(0);
  });
});

describe("duas ocorrências da mesma série no mesmo dia (revisão final do qa)", () => {
  // No domínio a ocorrência é itemId + dataOriginal. Se a de ontem foi movida ("esta")
  // para hoje, Hoje mostra duas ocorrências com o MESMO id. A chave vem da API (`key`),
  // então cada uma é tocada sozinha.
  const podcast = base.itens.find((i) => i.id === "i-podcast")!;
  const movida = {
    ...podcast,
    titulo: "Podcast (de ontem)",
    dataOriginal: "2026-12-01",
    chave: chaveDaOcorrencia("i-podcast", "2026-12-01"),
    movida: true,
  };
  const comMovida: Dados = { ...base, itens: [...base.itens, movida] };
  const pontosIngles = (d: Dados) => h(d, "h-ingles").pontosHoje;
  const pontosDoPodcast = podcast.vinculos.find((v) => v.habitoId === "h-ingles")!.pontos;

  it("controle: com uma ocorrência só, o toque soma uma vez", () => {
    const d = derivar(base, local({ "i-podcast": "concluida" }));
    expect(pontosIngles(d) - pontosIngles(base)).toBe(pontosDoPodcast);
  });

  it("tocar a movida de ontem não conclui a de hoje nem soma duas vezes", () => {
    const d = derivar(comMovida, { status: { [movida.chave]: "concluida" }, avulsos: [] });
    const status = d.itens.filter((i) => i.id === "i-podcast").map((i) => [i.dataOriginal, i.status]);
    expect(status).toEqual([
      ["2026-12-02", "pendente"],
      ["2026-12-01", "concluida"],
    ]);
    expect(pontosIngles(d) - pontosIngles(comMovida)).toBe(pontosDoPodcast);
  });
});

describe("otimista substituído pela resposta do servidor", () => {
  const chave = chaveDaOcorrencia("i-podcast", base.hoje);

  it("toque confirmado sai da conta quando chega uma base buscada depois da confirmação", () => {
    const toque: EstadoLocal = { status: { [chave]: "concluida" }, confirmados: { [chave]: 1000 }, avulsos: [] };
    // base buscada ANTES da confirmação: o otimista ainda vale
    const velha = { ...base, carregadoEm: 999 };
    expect(h(derivar(velha, toque), "h-ingles").pontosHoje).toBe(4);
    // base buscada depois: o servidor já tem o registro; o toque sai e vale a base (sem somar de novo)
    const servidor: Dados = {
      ...base,
      carregadoEm: 1000,
      itens: base.itens.map((i) => (i.chave === chave ? { ...i, status: "concluida" } : i)),
      habitos: base.habitos.map((x) => (x.id === "h-ingles" ? { ...x, pontosHoje: 4, bateuMeta: true } : x)),
    };
    expect(h(derivar(servidor, toque), "h-ingles").pontosHoje).toBe(4);
    expect(podar(servidor, toque)).toEqual({ status: {}, confirmados: {}, avulsos: [] });
  });

  it("avulso confirmado não conta duas vezes depois que a base o traz", () => {
    const avulso: RegistroAvulsoLocal = {
      id: "a",
      data: base.hoje,
      habitoId: "h-saude",
      nivel: "dificil",
      pontos: 3,
      confirmadoEm: 50,
    };
    const servidor: Dados = {
      ...base,
      carregadoEm: 60,
      habitos: base.habitos.map((x) => (x.id === "h-saude" ? { ...x, pontosHoje: 3 } : x)),
    };
    expect(h(derivar(servidor, { status: {}, avulsos: [avulso] }), "h-saude").pontosHoje).toBe(3);
  });

  it("os níveis do servidor valem sobre a estimativa (meta não batida com pontos ≥ meta)", () => {
    const servidor: Dados = {
      ...base,
      habitos: base.habitos.map((x) => (x.id === "h-ingles" ? { ...x, pontosHoje: 4, bateuMeta: false } : x)),
    };
    expect(h(derivar(servidor, { status: {}, avulsos: [] }), "h-ingles").bateuMeta).toBe(false);
  });
});
