import { describe, expect, it } from "vitest";
import type { ResultadoDaOcorrencia } from "../../src/dominio/agenda/index.js";
import { type DataCivil, somarDias } from "../../src/dominio/datas/index.js";
import {
  calendarioDoHabito,
  calendarioGeral,
  diaCongelado,
  type Dificuldade,
  estadoDoDia,
  type HabitoParaOfensiva,
  maiorOfensiva,
  ofensivaAtual,
  planejarAvulso,
  planejarDesfazerPontos,
  planejarRedataDePontos,
  planejarRegistro,
  type PontosNovos,
  somarPontosPorDia,
  planejarVersaoDoHabito,
  type VersaoDoHabito,
  versaoInicial,
  versaoVigente,
  type VinculoParaPontos,
} from "../../src/dominio/habitos/index.js";
import { resultadoPontua } from "../../src/dominio/agenda/status.js";
import { ErroDeDominio } from "../../src/lib/erros.js";
import { aleatorio } from "./gerador.js";

/**
 * Regra D (dia congelado) e regra A (vários hábitos) contra um "banco" em memória que
 * aplica os planos como a camada de banco aplicaria (desfazer antes de criar; apagar o
 * registro de ocorrência leva por CASCADE as linhas ainda ligadas a ele).
 *
 * Invariantes depois de CADA operação (registrar, trocar, desfazer, mover, avulso):
 * - a soma "ofensiva" de todo dia congelado não muda, por hábito, e o estado da geral
 *   nesses dias também não;
 * - nenhuma linha de pontos em dia futuro;
 * - os CHECKs e unicidades do banco valem (desfeito ⇒ contava e desligado;
 *   uma linha por registro e hábito);
 * - o histórico do registro bate com ele: pontua ⇒ uma linha por vínculo, no dia dele.
 */

interface Linha extends PontosNovos {
  id: string;
  desfeito: boolean;
  registro: string | null;
}

interface Registro {
  resultado: ResultadoDaOcorrencia;
  data: DataCivil;
  vinculos: VinculoParaPontos[];
}

const INICIO = "2026-09-01";
const HABITOS = ["h1", "h2", "h3"];

function simular(semente: number, dias: number) {
  const r = aleatorio(semente);
  const linhas = new Map<string, Linha>();
  const registros = new Map<string, Registro>();
  let seq = 0;
  const habitos: HabitoParaOfensiva[] = [];
  // Cada hábito com a configuração que vai mudando (meta, dias ativos, arquivar e
  // desarquivar) ao longo dos dias, por `planejarVersaoDoHabito` (regra E).
  const config = HABITOS.map(() => {
    const dias = [0, 1, 2, 3, 4, 5, 6].filter(() => r.proximo() < 0.7);
    return { versoes: [versaoInicial({ diasAtivos: dias.length ? dias : [1], metaDiaria: r.int(1, 6) }, INICIO)] };
  });
  let mudancasDeConfiguracao = 0;

  const dificuldade = (): Dificuldade => r.escolher(["facil", "media", "dificil"] as const);
  const doRegistro = (k: string) => [...linhas.values()].filter((l) => l.registro === k && !l.desfeito);

  function aplicarDesfazer(plano: { id: string; como: "apagar" | "marcarDesfeito" }[]) {
    for (const d of plano) {
      const l = linhas.get(d.id)!;
      if (d.como === "apagar") linhas.delete(d.id);
      else linhas.set(d.id, { ...l, desfeito: true, registro: null });
    }
  }
  function criar(novas: PontosNovos[], registro: string | null) {
    for (const n of novas) {
      const id = `p${++seq}`;
      linhas.set(id, { ...n, id, desfeito: false, registro });
    }
  }
  function calendarios() {
    const porDia = somarPontosPorDia(
      [...linhas.values()].map((l) => ({ ...l, contaParaOfensiva: l.contaParaOfensiva })),
      "ofensiva",
    );
    habitos.length = 0;
    HABITOS.forEach((h, i) =>
      habitos.push({
        criadoEm: INICIO,
        versoes: config[i]!.versoes,
        pontosPorDia: porDia.get(h) ?? new Map(),
      }),
    );
    return { porDia, geral: calendarioGeral(habitos) };
  }

  /** Foto dos dias congelados: soma por hábito e estado da geral. */
  function foto(hoje: DataCivil) {
    const { porDia, geral } = calendarios();
    const f: string[] = [];
    for (let d = INICIO; diaCongelado(d, hoje); d = somarDias(d, 1)) {
      const somas = HABITOS.map((h) => porDia.get(h)?.get(d) ?? 0).join(",");
      f.push(`${d}:${somas}:${estadoDoDia(geral, d, hoje)}`);
    }
    return f;
  }

  function conferir(hoje: DataCivil, ctx: string) {
    const ligadas = new Set<string>();
    for (const l of linhas.values()) {
      expect(l.data <= hoje, `${ctx} futuro: ${JSON.stringify(l)}`).toBe(true);
      if (l.desfeito) expect(l.contaParaOfensiva && l.registro === null, `${ctx} CHECK desfeito`).toBe(true);
      if (l.registro !== null) {
        const k = `${l.registro}|${l.habitoId}`;
        expect(ligadas.has(k), `${ctx} unique registro+hábito`).toBe(false);
        ligadas.add(k);
      }
    }
    for (const [k, reg] of registros) {
      const doReg = doRegistro(k);
      if (resultadoPontua(reg.resultado)) {
        expect(doReg.map((l) => l.habitoId).sort(), `${ctx} ${k}`).toEqual(reg.vinculos.map((v) => v.habitoId).sort());
        for (const l of doReg) {
          expect(l.data, ctx).toBe(reg.data);
          expect(l.dificuldade, ctx).toBe(reg.vinculos.find((v) => v.habitoId === l.habitoId)!.dificuldade);
        }
      } else expect(doReg, `${ctx} ${k}`).toEqual([]);
    }
  }

  let operacoes = 0;
  let congeladosTocados = 0;
  for (let dia = 0; dia < dias; dia++) {
    const hoje = somarDias(INICIO, dia);
    for (let op = r.int(0, 5); op > 0; op--) {
      const antes = foto(hoje);
      const tipo = r.int(0, 5);
      const ctx = `semente ${semente}, ${hoje}, op ${tipo}`;
      const passado = () => somarDias(hoje, -r.int(0, 6));
      if (tipo === 0 || registros.size === 0) {
        // Registrar uma ocorrência nova com 1 a 3 hábitos.
        const k = `o${++seq}`;
        const vinculos = HABITOS.filter(() => r.proximo() < 0.6).map((habitoId) => ({
          habitoId,
          dificuldade: dificuldade(),
          habitoArquivado: false,
        }));
        const reg: Registro = { resultado: r.escolher(["concluida", "fui", "naoFui"] as const), data: passado(), vinculos };
        const plano = planejarRegistro({
          atual: null,
          novo: reg.resultado,
          vinculos,
          pontosAtuais: [],
          dataDosPontos: reg.data,
          tituloDoItem: "Item",
          hoje,
        });
        registros.set(k, reg);
        criar(plano.pontos.criar, k);
        if (diaCongelado(reg.data, hoje)) congeladosTocados++;
      } else if (tipo === 1 || tipo === 2) {
        // Trocar o resultado ou desfazer (novo = null).
        const k = r.escolher([...registros.keys()]);
        const reg = registros.get(k)!;
        const novo = r.escolher([null, "concluida", "fui", "naoFui"] as const);
        const plano = planejarRegistro({
          atual: reg.resultado,
          novo,
          vinculos: reg.vinculos,
          pontosAtuais: doRegistro(k),
          dataDosPontos: reg.data,
          tituloDoItem: "Item",
          hoje,
        });
        aplicarDesfazer(plano.pontos.desfazer);
        criar(plano.pontos.criar, k);
        if (plano.registro === "apagar") {
          // CASCADE registro → pontos: o que ainda aponta para ele some.
          for (const l of doRegistro(k)) linhas.delete(l.id);
          registros.delete(k);
        } else if (novo !== null) reg.resultado = novo;
        if (diaCongelado(reg.data, hoje)) congeladosTocados++;
      } else if (tipo === 3) {
        // Mover a ocorrência registrada (às vezes para o futuro: recusado).
        const k = r.escolher([...registros.keys()]);
        const reg = registros.get(k)!;
        const novaData = r.proximo() < 0.15 ? somarDias(hoje, r.int(1, 3)) : passado();
        let plano;
        try {
          plano = planejarRedataDePontos(doRegistro(k), novaData, hoje);
        } catch (e) {
          expect(e, ctx).toBeInstanceOf(ErroDeDominio);
          expect(novaData > hoje && doRegistro(k).length > 0, ctx).toBe(true);
          continue;
        }
        // Sem pontos ("não fui"), `planejarRedataDePontos` deixa ir para o futuro; quem
        // recusa é `planejarEdicao` (recusarRegistroNoFuturo), antes. O fluxo real pára ali.
        if (novaData > hoje) continue;
        aplicarDesfazer(plano.desfazer);
        criar(plano.criar, k);
        if (diaCongelado(reg.data, hoje) || diaCongelado(novaData, hoje)) congeladosTocados++;
        reg.data = novaData;
      } else if (tipo === 5) {
        // Mudar meta, dias ativos ou arquivar/desarquivar um hábito (vale de hoje em diante).
        const c = r.escolher(config);
        const atual = c.versoes.at(-1)!;
        const sorteio = r.int(0, 2);
        const mudanca =
          sorteio === 0
            ? { metaDiaria: r.int(1, 6) }
            : sorteio === 1
              ? { diasAtivos: [0, 1, 2, 3, 4, 5, 6].filter(() => r.proximo() < 0.6).concat([r.int(0, 6)]) }
              : { arquivado: !atual.arquivado };
        const plano = planejarVersaoDoHabito(c.versoes, mudanca, hoje);
        if (plano.acao === "gravar") {
          c.versoes = [...c.versoes.filter((v) => v.vigenteDesde !== plano.versao.vigenteDesde), plano.versao];
        } else if (plano.acao === "remover") {
          c.versoes = c.versoes.filter((v) => v.vigenteDesde !== plano.vigenteDesde);
        }
        mudancasDeConfiguracao++;
      } else {
        // Avulso ou desfazer um avulso.
        const avulsos = [...linhas.values()].filter((l) => l.origem === "avulso" && !l.desfeito);
        if (avulsos.length > 0 && r.proximo() < 0.4) {
          const l = r.escolher(avulsos);
          aplicarDesfazer(planejarDesfazerPontos([l], hoje));
          if (diaCongelado(l.data, hoje)) congeladosTocados++;
        } else {
          criar([planejarAvulso({ id: r.escolher(HABITOS), arquivado: false }, { dificuldade: dificuldade(), data: passado() }, hoje)], null);
        }
      }
      operacoes++;
      expect(foto(hoje), `${ctx}: dia congelado mudou`).toEqual(antes);
      conferir(hoje, ctx);
    }
  }
  return { operacoes, congeladosTocados, mudancasDeConfiguracao };
}

describe("regra D: dia congelado não muda (com vários hábitos por item)", () => {
  it("registrar, trocar, desfazer, mover, avulso e mudar a configuração sorteados ao longo de 90 dias, 8 sementes", () => {
    let operacoes = 0;
    let congelados = 0;
    let mudancas = 0;
    for (const semente of [1, 2, 3, 5, 8, 13, 21, 34]) {
      const s = simular(semente, 90);
      operacoes += s.operacoes;
      congelados += s.congeladosTocados;
      mudancas += s.mudancasDeConfiguracao;
    }
    // O laço precisa ter mexido de verdade em dias congelados e na configuração.
    expect(operacoes).toBeGreaterThan(1500);
    expect(congelados).toBeGreaterThan(300);
    expect(mudancas).toBeGreaterThan(200);
  });
});

describe("regra E: configuração com vigência (arquivar, desarquivar, meta, dias ativos)", () => {
  const pontosPorDia = new Map(
    ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-20", "2026-11-21"].map((d) => [d, 1]),
  );
  const v0: VersaoDoHabito = { vigenteDesde: "2026-11-01", metaDiaria: 1, diasAtivos: [0, 1, 2, 3, 4, 5, 6], arquivado: false };
  const habito = (versoes: VersaoDoHabito[]): HabitoParaOfensiva => ({ criadoEm: "2026-11-01", versoes, pontosPorDia });
  const hoje = "2026-12-02";

  /** Aplica a mudança como o banco faria (upsert por dia, ou apaga a do dia). */
  function mudar(versoes: VersaoDoHabito[], mudanca: Parameters<typeof planejarVersaoDoHabito>[1], dia: DataCivil) {
    const plano = planejarVersaoDoHabito(versoes, mudanca, dia);
    if (plano.acao === "gravar") return [...versoes.filter((v) => v.vigenteDesde !== plano.versao.vigenteDesde), plano.versao];
    if (plano.acao === "remover") return versoes.filter((v) => v.vigenteDesde !== plano.vigenteDesde);
    return versoes;
  }

  it("desarquivar não reescreve os dias congelados do período arquivado (padrão: guardar os períodos)", () => {
    // Arquivado em 05/11 e desarquivado em 20/11. O período arquivado continua neutro: o
    // recorde (5 dias) e a geral daqueles dias não mudam.
    const arquivadas = mudar([v0], { arquivado: true }, "2026-11-05");
    const desarquivadas = mudar(arquivadas, { arquivado: false }, "2026-11-20");
    expect(desarquivadas).toHaveLength(3);
    const arquivado = calendarioDoHabito(habito(arquivadas));
    const desarquivado = calendarioDoHabito(habito(desarquivadas));
    for (let d = "2026-11-06"; d < "2026-11-20"; d = somarDias(d, 1)) {
      expect(diaCongelado(d, hoje)).toBe(true);
      expect(desarquivado.dia(d), d).toEqual(arquivado.dia(d));
      expect(desarquivado.dia(d), d).toEqual({ ativo: false, manteve: false, bateuMeta: false });
    }
    // Desarquivado, volta a contar a partir do dia 20. O período arquivado é neutro (não
    // quebra): a sequência vai de 01 a 05 e segue em 20 e 21.
    expect(desarquivado.dia("2026-11-20")).toEqual({ ativo: true, manteve: true, bateuMeta: true });
    expect(maiorOfensiva(desarquivado, hoje)).toEqual({ dias: 7, inicio: "2026-11-01", fim: "2026-11-21" });
    expect(maiorOfensiva(arquivado, hoje)?.dias).toBe(5);
  });

  it("mudar a meta ou os dias ativos não reescreve os dias congelados", () => {
    const antes = calendarioDoHabito(habito([v0]));
    const metaMaior = mudar([v0], { metaDiaria: 3 }, hoje);
    const soDiasUteis = mudar(metaMaior, { diasAtivos: [1, 2, 3, 4, 5] }, hoje);
    const depois = calendarioDoHabito(habito(soDiasUteis));
    for (let d = "2026-11-01"; d < hoje; d = somarDias(d, 1)) {
      expect(depois.dia(d), d).toEqual(antes.dia(d));
    }
    // Hoje (quarta) já vale a configuração nova.
    expect(versaoVigente(soDiasUteis, hoje)).toMatchObject({ metaDiaria: 3, diasAtivos: [1, 2, 3, 4, 5] });
    expect(versaoVigente(soDiasUteis, "2026-12-01").metaDiaria).toBe(1);
  });

  it("várias mudanças no mesmo dia viram uma versão; voltar ao que era apaga a de hoje", () => {
    const uma = mudar([v0], { metaDiaria: 3 }, hoje);
    const duas = mudar(uma, { diasAtivos: [1, 3] }, hoje);
    expect(duas).toHaveLength(2);
    expect(planejarVersaoDoHabito(duas, { metaDiaria: 3 }, hoje)).toEqual({ acao: "nada" });
    const deVolta = mudar(mudar(duas, { diasAtivos: [0, 1, 2, 3, 4, 5, 6] }, hoje), { metaDiaria: 1 }, hoje);
    expect(deVolta).toEqual([v0]);
    expect(() => planejarVersaoDoHabito([v0], { metaDiaria: 0 }, hoje)).toThrow(ErroDeDominio);
    expect(() => planejarVersaoDoHabito([v0], { diasAtivos: [] }, hoje)).toThrow(ErroDeDominio);
  });

  it("controle: enquanto arquivado, os dias depois do arquivamento são neutros na geral", () => {
    const geral = calendarioGeral([habito(mudar([v0], { arquivado: true }, "2026-11-05"))]);
    expect(geral.dia("2026-11-10")).toEqual({ ativo: false, manteve: false, bateuMeta: false });
    expect(ofensivaAtual(geral, "2026-11-10").dias).toBe(5);
  });
});
