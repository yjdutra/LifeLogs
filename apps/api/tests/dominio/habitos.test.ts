import { describe, expect, it } from "vitest";
import {
  calendarioDoHabito,
  contaParaOfensiva,
  hojeDoUsuario,
  calendarioGeral,
  estadoDoDia,
  type HabitoParaOfensiva,
  maiorOfensiva,
  melhorSemana,
  ofensivaAtual,
  PONTOS_POR_DIFICULDADE,
  planejarAvulso,
  planejarDesfazerPontos,
  planejarRedataDePontos,
  planejarRegistro,
  type PontosGravados,
  problemasDoHabito,
  progressoDoDia,
  resumirOfensiva,
  semana,
  somarPontosPorDia,
  type VinculoParaPontos,
} from "../../src/dominio/habitos/index.js";
import { ErroDeDominio } from "../../src/lib/erros.js";
import { type HabitoDeTeste, habitoDeTeste } from "./apoio.js";

// 2026-12-02 é quarta. Semana de 30/11 (seg) a 06/12 (dom).
const hoje = "2026-12-02";
const vinculo: VinculoParaPontos = { habitoId: "h1", dificuldade: "media", habitoArquivado: false };
const SEM_PONTOS = { desfazer: [], criar: [] };

/** `planejarRegistro` com um vínculo e sem pontos gravados, salvo o que se passar. */
const registrar = (
  atual: Parameters<typeof planejarRegistro>[0]["atual"],
  novo: Parameters<typeof planejarRegistro>[0]["novo"],
  p: Partial<Parameters<typeof planejarRegistro>[0]> = {},
) =>
  planejarRegistro({
    atual,
    novo,
    vinculos: [vinculo],
    pontosAtuais: [],
    dataDosPontos: hoje,
    tituloDoItem: "Academia",
    hoje,
    ...p,
  });

const gravado = (p: Partial<PontosGravados> = {}): PontosGravados => ({
  id: "p1",
  habitoId: "h1",
  origem: "ocorrencia",
  dificuldade: "media",
  pontos: 2,
  data: hoje,
  descricao: "Academia",
  contaParaOfensiva: true,
  ...p,
});

describe("pontuação", () => {
  it("fácil 1, média 2, difícil 3", () => {
    expect(PONTOS_POR_DIFICULDADE).toEqual({ facil: 1, media: 2, dificil: 3 });
  });

  it("concluir pontua com a dificuldade do vínculo, no dia da ocorrência", () => {
    expect(registrar(null, "concluida", { dataDosPontos: "2026-12-01", tituloDoItem: "Duolingo" })).toEqual({
      registro: "criar",
      pontos: {
        desfazer: [],
        criar: [
          {
            habitoId: "h1",
            origem: "ocorrencia",
            dificuldade: "media",
            pontos: 2,
            data: "2026-12-01",
            descricao: "Duolingo",
            contaParaOfensiva: true,
          },
        ],
      },
    });
  });

  it("vários hábitos por item: uma linha de pontos por hábito, cada um com a sua dificuldade (regra A)", () => {
    const vinculos: VinculoParaPontos[] = [
      { habitoId: "h1", dificuldade: "facil", habitoArquivado: false },
      { habitoId: "h2", dificuldade: "dificil", habitoArquivado: false },
      { habitoId: "h3", dificuldade: "media", habitoArquivado: true },
    ];
    const plano = registrar(null, "fui", { vinculos });
    expect(plano.pontos.criar.map((p) => [p.habitoId, p.pontos])).toEqual([
      ["h1", 1],
      ["h2", 3],
    ]);
    // Desfazer remove todas as linhas da ocorrência.
    const pontosAtuais = [gravado({ id: "a", habitoId: "h1" }), gravado({ id: "b", habitoId: "h2" })];
    expect(registrar("fui", null, { vinculos, pontosAtuais }).pontos).toEqual({
      desfazer: [
        { id: "a", como: "apagar" },
        { id: "b", como: "apagar" },
      ],
      criar: [],
    });
  });

  it("desfazer remove o registro e os pontos", () => {
    expect(registrar("fui", null, { pontosAtuais: [gravado()] })).toEqual({
      registro: "apagar",
      pontos: { desfazer: [{ id: "p1", como: "apagar" }], criar: [] },
    });
  });

  it("'não fui' só não pontua; trocar de 'fui' para 'não fui' tira os pontos e volta dá", () => {
    expect(registrar(null, "naoFui")).toEqual({ registro: "criar", pontos: SEM_PONTOS });
    expect(registrar("fui", "naoFui", { pontosAtuais: [gravado()] }).pontos.desfazer).toEqual([
      { id: "p1", como: "apagar" },
    ]);
    expect(registrar("naoFui", "fui").pontos.criar).toHaveLength(1);
    expect(registrar("naoFui", null)).toEqual({ registro: "apagar", pontos: SEM_PONTOS });
  });

  it("repetir o mesmo registro não duplica; sem vínculo ou hábito arquivado não pontua", () => {
    expect(registrar("fui", "fui")).toEqual({ registro: "nada", pontos: SEM_PONTOS });
    expect(registrar(null, "concluida", { vinculos: [] }).pontos).toEqual(SEM_PONTOS);
    expect(registrar(null, "concluida", { vinculos: [{ ...vinculo, habitoArquivado: true }] }).pontos).toEqual(SEM_PONTOS);
    // O mesmo hábito duas vezes (ou já pontuado) não gera linha repetida.
    expect(registrar(null, "fui", { vinculos: [vinculo, vinculo] }).pontos.criar).toHaveLength(1);
  });

  it("registro avulso: hoje por padrão, dia passado vale, futuro e arquivado não", () => {
    const habito = { id: "h1", arquivado: false };
    expect(planejarAvulso(habito, { dificuldade: "facil", descricao: " corri 30 min " }, hoje)).toEqual({
      habitoId: "h1",
      origem: "avulso",
      dificuldade: "facil",
      pontos: 1,
      data: hoje,
      descricao: "corri 30 min",
      contaParaOfensiva: true,
    });
    const anteontem = planejarAvulso(habito, { dificuldade: "dificil", data: "2026-11-30" }, hoje);
    expect(anteontem).toMatchObject({ data: "2026-11-30", pontos: 3, contaParaOfensiva: false });
    expect(() => planejarAvulso(habito, { dificuldade: "facil", data: "2026-12-03" }, hoje)).toThrow(ErroDeDominio);
    expect(() => planejarAvulso({ id: "h1", arquivado: true }, { dificuldade: "facil" }, hoje)).toThrow(/arquivado/);
  });

  it("progresso do dia = pontos / meta, com teto; o excedente fica no histórico", () => {
    expect(progressoDoDia(3, 4)).toEqual({ pontos: 3, meta: 4, pontosNoProgresso: 3, progresso: 0.75, metaBatida: false });
    expect(progressoDoDia(6, 4)).toEqual({ pontos: 6, meta: 4, pontosNoProgresso: 4, progresso: 1, metaBatida: true });
    expect(progressoDoDia(4, 4).metaBatida).toBe(true);
    // As combinações da proposta fecham a meta padrão.
    for (const combo of [[1, 1, 1, 1], [2, 2], [3, 1], [2, 1, 1]]) {
      expect(progressoDoDia(combo.reduce((a, b) => a + b), 4).metaBatida).toBe(true);
    }
  });

  it("soma por hábito e por dia", () => {
    const registros = [
      { habitoId: "h1", data: hoje, pontos: 2, contaParaOfensiva: true, desfeito: false },
      { habitoId: "h1", data: hoje, pontos: 3, contaParaOfensiva: true, desfeito: false },
      { habitoId: "h2", data: hoje, pontos: 1, contaParaOfensiva: true, desfeito: false },
      { habitoId: "h2", data: "2026-11-20", pontos: 3, contaParaOfensiva: false, desfeito: false },
    ];
    const soma = somarPontosPorDia(registros, "historico");
    expect(soma.get("h1")?.get(hoje)).toBe(5);
    expect(soma.get("h2")?.get(hoje)).toBe(1);
    // O histórico de pontos tem o registro tardio; a ofensiva, não.
    expect(soma.get("h2")?.get("2026-11-20")).toBe(3);
    const daOfensiva = somarPontosPorDia(registros, "ofensiva");
    expect(daOfensiva.get("h2")?.has("2026-11-20")).toBe(false);
  });

  it("valida o hábito", () => {
    expect(problemasDoHabito({ nome: "Ler", diasAtivos: [1, 2, 3, 4, 5], metaDiaria: 4 })).toEqual([]);
    expect(problemasDoHabito({ nome: "", diasAtivos: [], metaDiaria: 0 })).toHaveLength(3);
  });
});

const habito = (pontos: Record<string, number>, p: HabitoDeTeste = {}): HabitoParaOfensiva => habitoDeTeste(pontos, p);

const DIAS_UTEIS = [1, 2, 3, 4, 5];

describe("ofensiva", () => {
  it("hoje, ontem e anteontem com um buraco antes: 3", () => {
    const cal = calendarioDoHabito(habito({ "2026-11-27": 1, "2026-11-30": 1, "2026-12-01": 2, "2026-12-02": 1 }));
    expect(ofensivaAtual(cal, hoje)).toEqual({ dias: 3, hojeFeito: true, emRisco: false });
  });

  it("hoje ainda sem registro não quebra: fica em risco", () => {
    const cal = calendarioDoHabito(habito({ "2026-11-30": 1, "2026-12-01": 1 }));
    expect(ofensivaAtual(cal, hoje)).toEqual({ dias: 2, hojeFeito: false, emRisco: true });
  });

  it("fim de semana fora dos dias ativos não quebra (e não soma)", () => {
    // sex 27/11, seg 30/11, ter 01/12; sáb e dom sem nada.
    const cal = calendarioDoHabito(
      habito({ "2026-11-27": 1, "2026-11-30": 1, "2026-12-01": 1 }, { diasAtivos: DIAS_UTEIS }),
    );
    expect(ofensivaAtual(cal, hoje).dias).toBe(3);
  });

  it("registro em dia fora dos ativos soma", () => {
    const cal = calendarioDoHabito(
      habito({ "2026-11-28": 1, "2026-11-30": 1, "2026-12-01": 1 }, { diasAtivos: DIAS_UTEIS }),
    );
    expect(ofensivaAtual(cal, hoje).dias).toBe(3);
  });

  it("hoje fora dos dias ativos e sem registro: não está em risco", () => {
    const cal = calendarioDoHabito(habito({ "2026-12-04": 1 }, { diasAtivos: DIAS_UTEIS }));
    expect(ofensivaAtual(cal, "2026-12-05")).toEqual({ dias: 1, hojeFeito: false, emRisco: false });
  });

  it("dia ativo passado sem registro quebra; não conta antes do início do hábito", () => {
    const cal = calendarioDoHabito(habito({ "2026-12-02": 1 }, { criadoEm: "2026-12-02" }));
    expect(ofensivaAtual(cal, hoje).dias).toBe(1);
    expect(ofensivaAtual(calendarioDoHabito(habito({ "2026-11-30": 1 })), hoje).dias).toBe(0);
  });

  it("registro avulso anterior à criação puxa o início para trás", () => {
    const cal = calendarioDoHabito(habito({ "2026-11-29": 1, "2026-12-01": 1 }, { criadoEm: "2026-12-01" }));
    expect(cal.inicio).toBe("2026-11-29");
    expect(estadoDoDia(cal, "2026-11-30", hoje)).toBe("nada");
  });

  it("recorde: a maior ofensiva (empate fica com a mais recente)", () => {
    const cal = calendarioDoHabito(
      habito({
        "2026-11-02": 1, "2026-11-03": 1, "2026-11-04": 1,
        "2026-11-10": 1, "2026-11-11": 1, "2026-11-12": 1,
        "2026-12-02": 1,
      }),
    );
    expect(maiorOfensiva(cal, hoje)).toEqual({ dias: 3, inicio: "2026-11-10", fim: "2026-11-12" });
    expect(maiorOfensiva(calendarioDoHabito(habito({})), hoje)).toBeNull();
  });

  it("estado do dia no histórico", () => {
    const cal = calendarioDoHabito(
      habito({ "2026-11-30": 4, "2026-12-01": 1 }, { diasAtivos: DIAS_UTEIS, criadoEm: "2026-11-27" }),
    );
    expect(estadoDoDia(cal, "2026-11-30", hoje)).toBe("metaBatida");
    expect(estadoDoDia(cal, "2026-12-01", hoje)).toBe("ofensivaMantida");
    expect(estadoDoDia(cal, "2026-11-27", hoje)).toBe("nada");
    expect(estadoDoDia(cal, "2026-11-28", hoje)).toBe("inativo");
    expect(estadoDoDia(cal, "2026-11-20", hoje)).toBe("antesDoInicio");
    expect(estadoDoDia(cal, hoje, hoje)).toBe("pendente");
    expect(estadoDoDia(cal, "2026-12-03", hoje)).toBe("futuro");
  });
});

describe("semana e meta", () => {
  it("semana: dias ativos que bateram a meta (3 de 5)", () => {
    const cal = calendarioDoHabito(
      habito(
        { "2026-11-30": 4, "2026-12-01": 6, "2026-12-02": 3, "2026-12-03": 4, "2026-12-05": 9 },
        { diasAtivos: DIAS_UTEIS },
      ),
    );
    // Sábado (05/12) bateu, mas não é dia ativo: fica fora do "3 de 5".
    expect(semana(cal, hoje)).toEqual({ segunda: "2026-11-30", diasAtivos: 5, diasComMeta: 3 });
  });

  it("a meta é a do hábito", () => {
    const cal = calendarioDoHabito(habito({ "2026-12-01": 2 }, { metaDiaria: 2 }));
    expect(estadoDoDia(cal, "2026-12-01", hoje)).toBe("metaBatida");
  });

  it("melhor semana: mais dias com meta (empate: a mais recente)", () => {
    const cal = calendarioDoHabito(
      habito({
        "2026-11-02": 4, "2026-11-03": 4,
        "2026-11-16": 4, "2026-11-17": 4,
        "2026-11-23": 4,
      }),
    );
    expect(melhorSemana(cal, hoje)).toEqual({ segunda: "2026-11-16", diasAtivos: 7, diasComMeta: 2 });
    expect(melhorSemana(calendarioDoHabito(habito({ "2026-12-01": 1 })), hoje)).toBeNull();
  });

  it("semana do início do hábito só conta os dias desde a criação", () => {
    const cal = calendarioDoHabito(habito({}, { criadoEm: "2026-12-02" }));
    expect(semana(cal, hoje).diasAtivos).toBe(5); // qua a dom
  });
});

describe("geral", () => {
  const leitura = habito({ "2026-11-30": 4, "2026-12-01": 4 }, { diasAtivos: DIAS_UTEIS });
  const corrida = habito({ "2026-11-30": 1, "2026-12-02": 4 }, { diasAtivos: [1, 3, 5], metaDiaria: 4 });

  it("mantém se algum hábito teve registro; neutro quando nenhum está ativo", () => {
    const cal = calendarioGeral([leitura, corrida]);
    expect(ofensivaAtual(cal, hoje).dias).toBe(3);
    // Domingo 29/11: nenhum dos dois ativo, sem registro: não quebra.
    expect(cal.dia("2026-11-29")).toEqual({ ativo: false, manteve: false, bateuMeta: false });
  });

  it("bate a meta só se todos os hábitos ativos no dia bateram", () => {
    const cal = calendarioGeral([leitura, corrida]);
    expect(cal.dia("2026-11-30").bateuMeta).toBe(false); // corrida fez 1 de 4
    expect(cal.dia("2026-12-01").bateuMeta).toBe(true); // corrida não é ativa na terça
    expect(cal.dia("2026-12-02").bateuMeta).toBe(false); // leitura não fez nada
  });

  it("registro num hábito que não é ativo no dia não mantém a geral", () => {
    // Terça 01/12: só a leitura é ativa e não fez nada; a corrida (seg/qua/sex) registrou.
    const leituraParada = habito({ "2026-11-30": 4 }, { diasAtivos: DIAS_UTEIS });
    const corridaNaTerca = habito({ "2026-11-30": 1, "2026-12-01": 2 }, { diasAtivos: [1, 3, 5] });
    const geral = calendarioGeral([leituraParada, corridaNaTerca]);
    expect(geral.dia("2026-12-01")).toEqual({ ativo: true, manteve: false, bateuMeta: false });
    expect(ofensivaAtual(geral, hoje)).toEqual({ dias: 0, hojeFeito: false, emRisco: false });
    // Para o próprio hábito, o registro fora dos dias ativos soma.
    expect(ofensivaAtual(calendarioDoHabito(corridaNaTerca), hoje).dias).toBe(2);
  });

  it("sem hábitos: tudo zerado", () => {
    const resumo = resumirOfensiva(calendarioGeral([]), hoje);
    expect(resumo.atual.dias).toBe(0);
    expect(resumo.recorde).toBeNull();
    expect(resumo.melhorSemana).toBeNull();
  });
});

describe("marcar o passado", () => {
  const SP = "America/Sao_Paulo";
  const NY = "America/New_York";
  const contaAgora = (data: string, agora: string, fuso: string) =>
    contaParaOfensiva(data, hojeDoUsuario(new Date(agora), fuso));

  it("hoje e ontem contam; antes de ontem e futuro, não", () => {
    expect(contaParaOfensiva(hoje, hoje)).toBe(true);
    expect(contaParaOfensiva("2026-12-01", hoje)).toBe(true);
    expect(contaParaOfensiva("2026-11-30", hoje)).toBe(false);
    expect(contaParaOfensiva("2026-12-03", hoje)).toBe(false);
  });

  it("vira à meia-noite do fuso do usuário, não à do UTC", () => {
    // 23:59 de 02/12 em São Paulo (02:59Z do dia 03): 01/12 ainda é ontem.
    expect(contaAgora("2026-12-01", "2026-12-03T02:59:59Z", SP)).toBe(true);
    // 00:00 de 03/12 em São Paulo: 01/12 virou antes de ontem.
    expect(contaAgora("2026-12-01", "2026-12-03T03:00:00Z", SP)).toBe(false);
    expect(contaAgora("2026-12-02", "2026-12-03T03:00:00Z", SP)).toBe(true);
  });

  it("no dia em que o relógio pula (8/3, dia de 23 h em Nova York)", () => {
    // 23:59 EDT de 08/03 = 03:59Z de 09/03: hoje ainda é 08/03.
    expect(contaAgora("2026-03-07", "2026-03-09T03:59:00Z", NY)).toBe(true);
    // 00:00 EDT de 09/03 = 04:00Z.
    expect(contaAgora("2026-03-07", "2026-03-09T04:00:00Z", NY)).toBe(false);
  });

  it("no dia em que o relógio volta (1º/11, dia de 25 h em Nova York)", () => {
    // 23:59 EST de 01/11 = 04:59Z de 02/11: o dia teve 25 h, e ainda é 01/11.
    expect(contaAgora("2026-10-31", "2026-11-02T04:59:00Z", NY)).toBe(true);
    expect(contaAgora("2026-10-31", "2026-11-02T05:00:00Z", NY)).toBe(false);
  });

  it("concluir a ocorrência de anteontem pontua no histórico, mas não na ofensiva", () => {
    const plano = registrar(null, "concluida", { dataDosPontos: "2026-11-30" });
    expect(plano.pontos.criar).toMatchObject([{ pontos: 2, data: "2026-11-30", contaParaOfensiva: false }]);
    const ontem = registrar(null, "fui", { dataDosPontos: "2026-12-01" });
    expect(ontem.pontos.criar).toMatchObject([{ contaParaOfensiva: true }]);
  });

  it("registro tardio não muda ofensiva, meta do dia nem recordes", () => {
    const registros = [
      { habitoId: "h1", data: "2026-11-28", pontos: 4, contaParaOfensiva: true, desfeito: false },
      { habitoId: "h1", data: "2026-11-29", pontos: 4, contaParaOfensiva: true, desfeito: false },
      // 30/11 marcado só hoje (02/12): fica no histórico, fora da ofensiva.
      { habitoId: "h1", data: "2026-11-30", pontos: 4, contaParaOfensiva: false, desfeito: false },
      { habitoId: "h1", data: "2026-12-01", pontos: 4, contaParaOfensiva: true, desfeito: false },
      { habitoId: "h1", data: "2026-12-02", pontos: 4, contaParaOfensiva: true, desfeito: false },
    ];
    const pontosPorDia = somarPontosPorDia(registros, "ofensiva").get("h1")!;
    const cal = calendarioDoHabito(habito({}, { pontosPorDia, criadoEm: "2026-11-28" }));
    expect(ofensivaAtual(cal, hoje).dias).toBe(2);
    expect(maiorOfensiva(cal, hoje)?.dias).toBe(2);
    expect(estadoDoDia(cal, "2026-11-30", hoje)).toBe("nada");
    expect(semana(cal, hoje).diasComMeta).toBe(2);
    expect(somarPontosPorDia(registros, "historico").get("h1")?.get("2026-11-30")).toBe(4);
  });
});

describe("dia congelado (regra D: mais antigo que ontem)", () => {
  it("desfazer pontos de dia congelado que contavam: marca como desfeito; senão, apaga", () => {
    expect(
      planejarDesfazerPontos(
        [
          gravado({ id: "hoje", data: hoje }),
          gravado({ id: "ontem", data: "2026-12-01" }),
          gravado({ id: "congelado", data: "2026-11-30" }),
          gravado({ id: "tardio", data: "2026-11-30", contaParaOfensiva: false }),
        ],
        hoje,
      ),
    ).toEqual([
      { id: "hoje", como: "apagar" },
      { id: "ontem", como: "apagar" },
      { id: "congelado", como: "marcarDesfeito" },
      { id: "tardio", como: "apagar" },
    ]);
  });

  it("desfazer ou trocar para 'não fui' num dia congelado não muda a ofensiva; o histórico, sim (achado 5)", () => {
    // 29/11 e 30/11 feitos na hora; hoje (02/12) o 30/11 é desfeito.
    const plano = registrar("fui", "naoFui", { pontosAtuais: [gravado({ data: "2026-11-30" })] });
    expect(plano.pontos.desfazer).toEqual([{ id: "p1", como: "marcarDesfeito" }]);
    const linhas = [
      { habitoId: "h1", data: "2026-11-29", pontos: 2, contaParaOfensiva: true, desfeito: false },
      { habitoId: "h1", data: "2026-11-30", pontos: 2, contaParaOfensiva: true, desfeito: true },
      { habitoId: "h1", data: "2026-12-01", pontos: 2, contaParaOfensiva: true, desfeito: false },
    ];
    expect(somarPontosPorDia(linhas, "historico").get("h1")?.has("2026-11-30")).toBe(false);
    const cal = calendarioDoHabito(habito({}, { pontosPorDia: somarPontosPorDia(linhas, "ofensiva").get("h1")! }));
    expect(ofensivaAtual(cal, hoje).dias).toBe(3);
  });

  it("mover ocorrência registrada: o dia congelado fica; o novo dia conta se for hoje ou ontem", () => {
    const pontos = [gravado({ data: "2026-11-25" })];
    const paraOntem = planejarRedataDePontos(pontos, "2026-12-01", hoje);
    expect(paraOntem.desfazer).toEqual([{ id: "p1", como: "marcarDesfeito" }]);
    expect(paraOntem.criar).toEqual([
      {
        habitoId: "h1",
        origem: "ocorrencia",
        dificuldade: "media",
        pontos: 2,
        data: "2026-12-01",
        descricao: "Academia",
        contaParaOfensiva: true,
      },
    ]);
    const paraOutroCongelado = planejarRedataDePontos(pontos, "2026-11-20", hoje);
    expect(paraOutroCongelado.criar[0]?.contaParaOfensiva).toBe(false);
    // De hoje para anteontem: hoje ainda está aberto (apaga) e anteontem não ganha ofensiva.
    const deHoje = planejarRedataDePontos([gravado()], "2026-11-30", hoje);
    expect(deHoje).toMatchObject({ desfazer: [{ como: "apagar" }], criar: [{ contaParaOfensiva: false }] });
    expect(planejarRedataDePontos([gravado()], hoje, hoje)).toEqual({ desfazer: [], criar: [] });
  });

  it("mover pontos para o futuro é recusado", () => {
    expect(() => planejarRedataDePontos([gravado()], "2026-12-03", hoje)).toThrow(/Desfaça o registro/);
    expect(() => planejarRedataDePontos([gravado()], "2026-02-30", hoje)).toThrow(/inválida/);
  });

  it("registrar em dia futuro é recusado pelo próprio planejarRegistro (2ª revisão do qa); desfazer, não", () => {
    const amanha = "2026-12-03";
    for (const novo of ["concluida", "fui", "naoFui"] as const) {
      expect(() => registrar(null, novo, { dataDosPontos: amanha }), novo).toThrow(/dia futuro/);
    }
    expect(() => registrar("naoFui", "fui", { dataDosPontos: amanha })).toThrow(/dia futuro/);
    // Desfazer o que houver num dia futuro (dado antigo, fuso que mudou) limpa sem criar nada.
    const desfazer = registrar("fui", null, { dataDosPontos: amanha, pontosAtuais: [gravado({ data: amanha })] });
    expect(desfazer).toEqual({ registro: "apagar", pontos: { desfazer: [{ id: "p1", como: "apagar" }], criar: [] } });
  });
});

describe("hábito arquivado na geral (regra E)", () => {
  // Leitura arquivada em 01/12; corrida só começa a registrar em 01/12.
  const leitura = habito({ "2026-11-28": 1, "2026-11-29": 1, "2026-11-30": 1 }, { arquivadoEm: "2026-12-01" });
  const corrida = habito({ "2026-12-01": 1, [hoje]: 1 }, { criadoEm: "2026-11-01" });

  it("vale nos dias anteriores ao arquivamento: arquivar não reescreve o passado (achado 3)", () => {
    const geral = calendarioGeral([leitura, corrida]);
    expect(geral.dia("2026-11-30")).toMatchObject({ ativo: true, manteve: true });
    expect(ofensivaAtual(geral, hoje).dias).toBe(5);
  });

  it("no dia do arquivamento só entra se teve registro; depois, some", () => {
    const semRegistro = calendarioDoHabito(leitura);
    expect(semRegistro.dia("2026-12-01")).toEqual({ ativo: false, manteve: false, bateuMeta: false });
    expect(semRegistro.dia(hoje)).toEqual({ ativo: false, manteve: false, bateuMeta: false });
    const comRegistro = calendarioDoHabito(habito({ "2026-12-01": 4 }, { arquivadoEm: "2026-12-01" }));
    expect(comRegistro.dia("2026-12-01")).toEqual({ ativo: true, manteve: true, bateuMeta: true });
    // Sem outro hábito, a geral fica neutra depois do arquivamento (não quebra nem soma).
    expect(ofensivaAtual(calendarioGeral([leitura]), hoje)).toEqual({ dias: 3, hojeFeito: false, emRisco: false });
  });
});
